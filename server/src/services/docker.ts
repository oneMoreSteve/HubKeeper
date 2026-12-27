import { fetch as undiciFetch, type RequestInit as UndiciRequestInit, type Response as UndiciResponse } from 'undici';

export type DockerFetch = (input: string, init?: UndiciRequestInit) => Promise<UndiciResponse>;

export class DockerError extends Error {
  constructor(
    readonly code: 'docker_disabled' | 'docker_unreachable' | 'docker_forbidden' | 'container_not_found' | 'docker_error',
    message: string,
    readonly httpStatus: number,
  ) {
    super(message);
    this.name = 'DockerError';
  }
}

export interface ContainerState {
  name: string;
  image: string;
  status: string;
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  health: string | null;
  restartCount: number;
  tty: boolean;
}

export interface LogLine {
  stream: 'stdout' | 'stderr';
  text: string;
}

/**
 * Démultiplexe le flux de logs Docker (sans TTY) : trames de 8 octets
 * [type, 0, 0, 0, taille BE32] suivies de la charge utile. Avec TTY, le flux est brut.
 * Produit des lignes complètes.
 */
export async function* demuxDockerLogs(source: AsyncIterable<Uint8Array>, tty: boolean): AsyncGenerator<LogLine> {
  let buf = Buffer.alloc(0);
  const partial: Record<'stdout' | 'stderr', string> = { stdout: '', stderr: '' };

  const emitText = function* (stream: 'stdout' | 'stderr', chunk: Buffer): Generator<LogLine> {
    partial[stream] += chunk.toString('utf8');
    let idx: number;
    while ((idx = partial[stream].indexOf('\n')) !== -1) {
      const line = partial[stream].slice(0, idx).replace(/\r$/, '');
      partial[stream] = partial[stream].slice(idx + 1);
      yield { stream, text: line };
    }
  };

  for await (const chunk of source) {
    if (tty) {
      yield* emitText('stdout', Buffer.from(chunk));
      continue;
    }
    buf = buf.length === 0 ? Buffer.from(chunk) : Buffer.concat([buf, Buffer.from(chunk)]);
    while (buf.length >= 8) {
      const type = buf[0];
      const size = buf.readUInt32BE(4);
      if (buf.length < 8 + size) break;
      const payload = buf.subarray(8, 8 + size);
      buf = buf.subarray(8 + size);
      yield* emitText(type === 2 ? 'stderr' : 'stdout', payload);
    }
  }
  for (const stream of ['stdout', 'stderr'] as const) {
    if (partial[stream]) yield { stream, text: partial[stream] };
  }
}

export interface DockerClientOptions {
  baseUrl: string | undefined;
  containerName: string;
  fetchImpl?: DockerFetch;
  timeoutMs?: number;
}

/** Client minimal de l'API Docker via la garde en liste blanche (état, journaux, redémarrage). */
export class DockerClient {
  readonly enabled: boolean;
  private readonly baseUrl: string;
  private readonly fetchImpl: DockerFetch;
  private readonly timeoutMs: number;
  readonly containerName: string;

  constructor(opts: DockerClientOptions) {
    this.enabled = Boolean(opts.baseUrl);
    this.baseUrl = (opts.baseUrl ?? '').replace(/\/+$/, '');
    this.containerName = opts.containerName;
    this.fetchImpl = opts.fetchImpl ?? (undiciFetch as unknown as DockerFetch);
    this.timeoutMs = opts.timeoutMs ?? 10_000;
  }

  private url(path: string): string {
    return `${this.baseUrl}/containers/${encodeURIComponent(this.containerName)}${path}`;
  }

  private async request(path: string, init: UndiciRequestInit = {}, signal?: AbortSignal): Promise<UndiciResponse> {
    if (!this.enabled) throw new DockerError('docker_disabled', 'Accès Docker non configuré (DOCKER_PROXY_URL)', 503);
    let res: UndiciResponse;
    try {
      res = await this.fetchImpl(this.url(path), { ...init, signal: signal ?? AbortSignal.timeout(this.timeoutMs) });
    } catch (err) {
      throw new DockerError('docker_unreachable', `Proxy Docker injoignable : ${err instanceof Error ? err.message : String(err)}`, 503);
    }
    if (res.status === 403) throw new DockerError('docker_forbidden', 'Opération refusée par la garde Docker (liste blanche : état, journaux et redémarrage du conteneur du jeu seulement)', 403);
    if (res.status === 404) throw new DockerError('container_not_found', `Conteneur « ${this.containerName} » introuvable`, 404);
    if (res.status >= 400) {
      let msg = `HTTP ${res.status}`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body?.message) msg = body.message;
      } catch {
        /* pas de corps JSON */
      }
      throw new DockerError('docker_error', msg, 502);
    }
    return res;
  }

  async inspect(): Promise<ContainerState> {
    const res = await this.request('/json');
    const j = (await res.json()) as {
      Name?: string;
      Config?: { Image?: string; Tty?: boolean };
      RestartCount?: number;
      State?: { Status?: string; Running?: boolean; StartedAt?: string; FinishedAt?: string; Health?: { Status?: string } };
    };
    const zero = (d?: string) => (!d || d.startsWith('0001-01-01') ? null : d);
    return {
      name: (j.Name ?? this.containerName).replace(/^\//, ''),
      image: j.Config?.Image ?? '',
      status: j.State?.Status ?? 'unknown',
      running: Boolean(j.State?.Running),
      startedAt: zero(j.State?.StartedAt),
      finishedAt: zero(j.State?.FinishedAt),
      health: j.State?.Health?.Status ?? null,
      restartCount: j.RestartCount ?? 0,
      tty: Boolean(j.Config?.Tty),
    };
  }

  /** Flux de lignes de log ; `signal` interrompt le suivi. */
  async *logs(opts: { tail?: number; follow?: boolean; signal?: AbortSignal } = {}): AsyncGenerator<LogLine> {
    const state = await this.inspect();
    const params = new URLSearchParams({
      stdout: '1',
      stderr: '1',
      timestamps: '0',
      tail: String(opts.tail ?? 200),
      follow: opts.follow ? '1' : '0',
    });
    const res = await this.request(`/logs?${params}`, {}, opts.signal ?? new AbortController().signal);
    if (!res.body) return;
    yield* demuxDockerLogs(res.body as unknown as AsyncIterable<Uint8Array>, state.tty);
  }

  async restart(timeoutSeconds = 10): Promise<void> {
    await this.request(`/restart?t=${timeoutSeconds}`, { method: 'POST' }, AbortSignal.timeout((timeoutSeconds + 20) * 1000));
  }
}
