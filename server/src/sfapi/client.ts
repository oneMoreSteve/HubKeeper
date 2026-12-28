import { FormData, fetch as undiciFetch, type Dispatcher, type RequestInit as UndiciRequestInit, type Response as UndiciResponse } from 'undici';
import type { ZodType } from 'zod';
import { SatisfactoryApiError, SatisfactoryResponseError, SatisfactoryUnreachableError } from './errors.js';
import { normalizeKeys } from './normalize.js';
import {
  enumerateSessionsSchema,
  healthCheckSchema,
  passwordLoginSchema,
  queryServerStateSchema,
  runCommandSchema,
  serverOptionsSchema,
  type EnumerateSessions,
  type FileResponse,
  type HealthCheck,
  type PrivilegeLevel,
  type RunCommandResult,
  type ServerGameState,
  type ServerOptions,
} from './types.js';

export type FetchLike = (input: string, init?: UndiciRequestInit) => Promise<UndiciResponse>;

export interface SatisfactoryClientOptions {
  host: string;
  port?: number;
  /** Token applicatif (server.GenerateAPIToken). Peut être absent pour PasswordLogin. */
  token?: string | null;
  dispatcher?: Dispatcher;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

export interface CallOptions<T> {
  schema?: ZodType<T, unknown>;
  timeoutMs?: number;
  /** Remplace le token de l'instance (null = aucun en-tête Authorization). */
  token?: string | null;
}

export interface UploadSaveGameInput {
  saveName: string;
  file: Uint8Array | Blob;
  fileName?: string;
  loadSaveGame?: boolean;
  enableAdvancedGameSettings?: boolean;
}

const HTTP_FALLBACK_CODES: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  415: 'unsupported_media',
  500: 'server_error',
};

/** Client de l'API HTTPS du serveur dédié (`POST /api/v1`, `{function, data}`). */
export class SatisfactoryClient {
  readonly baseUrl: string;
  private readonly token: string | null;
  private readonly dispatcher: Dispatcher | undefined;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(opts: SatisfactoryClientOptions) {
    const host = opts.host.includes(':') && !opts.host.startsWith('[') ? `[${opts.host}]` : opts.host;
    this.baseUrl = `https://${host}:${opts.port ?? 7777}/api/v1`;
    this.token = opts.token ?? null;
    this.dispatcher = opts.dispatcher;
    this.fetchImpl = opts.fetchImpl ?? (undiciFetch as unknown as FetchLike);
    this.timeoutMs = opts.timeoutMs ?? 20_000;
  }

  // ---------------------------------------------------------------- transport

  private headers(token: string | null | undefined, extra: Record<string, string> = {}): Record<string, string> {
    const h: Record<string, string> = { Accept: 'application/json', ...extra };
    const t = token === undefined ? this.token : token;
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  }

  private async send(init: UndiciRequestInit, timeoutMs: number): Promise<UndiciResponse> {
    try {
      return await this.fetchImpl(this.baseUrl, {
        ...init,
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        ...(this.dispatcher ? { dispatcher: this.dispatcher } : {}),
      });
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : String(cause);
      throw new SatisfactoryUnreachableError(`Satisfactory server unreachable: ${msg}`, { cause });
    }
  }

  private async parseJsonBody(res: UndiciResponse): Promise<unknown> {
    const text = await res.text();
    if (text.trim() === '') return undefined;
    try {
      return JSON.parse(text);
    } catch (cause) {
      throw new SatisfactoryResponseError(`Non-JSON response from the server (HTTP ${res.status})`, { cause });
    }
  }

  private throwIfError(status: number, body: unknown): void {
    if (body && typeof body === 'object' && 'errorCode' in body) {
      const b = body as { errorCode: string; errorMessage?: string; errorData?: unknown };
      throw new SatisfactoryApiError(b.errorCode, b.errorMessage, status, b.errorData);
    }
    if (status >= 400) {
      throw new SatisfactoryApiError(HTTP_FALLBACK_CODES[status] ?? `http_${status}`, `HTTP ${status}`, status);
    }
  }

  /** Appel générique : renvoie `data` normalisé (ou undefined si 204 / pas de données). */
  async call<T = unknown>(fn: string, data: Record<string, unknown> = {}, opts: CallOptions<T> = {}): Promise<T | undefined> {
    const res = await this.send(
      {
        headers: this.headers(opts.token, { 'Content-Type': 'application/json; charset=utf-8' }),
        body: JSON.stringify({ function: fn, data }),
      },
      opts.timeoutMs ?? this.timeoutMs,
    );
    return this.handleJsonResponse(res, opts.schema);
  }

  private async handleJsonResponse<T>(res: UndiciResponse, schema?: ZodType<T, unknown>): Promise<T | undefined> {
    if (res.status === 204) return undefined;
    const body = await this.parseJsonBody(res);
    this.throwIfError(res.status, body);
    if (body === undefined) return undefined;
    const envelope = body as { data?: unknown };
    const payload = normalizeKeys(envelope.data ?? body);
    if (!schema) return payload as T;
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new SatisfactoryResponseError(`Unexpected response: ${parsed.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`, {
        cause: parsed.error,
      });
    }
    return parsed.data;
  }

  // ---------------------------------------------------------------- fonctions

  /** Sans jeton : cette fonction n'en demande pas, et le jeu la refuse si on en joint un mauvais. */
  async healthCheck(timeoutMs?: number): Promise<HealthCheck> {
    const r = await this.call('HealthCheck', { ClientCustomData: '' }, { schema: healthCheckSchema, timeoutMs, token: null });
    if (!r) throw new SatisfactoryResponseError('HealthCheck without data');
    return r;
  }

  async verifyAuthenticationToken(): Promise<void> {
    await this.call('VerifyAuthenticationToken');
  }

  async queryServerState(timeoutMs?: number): Promise<ServerGameState> {
    const r = await this.call('QueryServerState', {}, { schema: queryServerStateSchema, timeoutMs });
    if (!r) throw new SatisfactoryResponseError('QueryServerState without data');
    return r.serverGameState;
  }

  async enumerateSessions(): Promise<EnumerateSessions> {
    const r = await this.call('EnumerateSessions', {}, { schema: enumerateSessionsSchema });
    return r ?? { sessions: [], currentSessionIndex: -1 };
  }

  async saveGame(saveName: string): Promise<void> {
    await this.call('SaveGame', { SaveName: saveName });
  }

  async loadGame(saveName: string, enableAdvancedGameSettings = false): Promise<void> {
    await this.call('LoadGame', { SaveName: saveName, EnableAdvancedGameSettings: enableAdvancedGameSettings });
  }

  async deleteSaveFile(saveName: string): Promise<void> {
    await this.call('DeleteSaveFile', { SaveName: saveName });
  }

  async runCommand(command: string): Promise<RunCommandResult> {
    const r = await this.call('RunCommand', { Command: command }, { schema: runCommandSchema });
    return r ?? { commandResult: '', returnValue: false };
  }

  async shutdown(): Promise<void> {
    await this.call('Shutdown');
  }

  async getServerOptions(): Promise<ServerOptions> {
    const r = await this.call('GetServerOptions', {}, { schema: serverOptionsSchema });
    return r ?? { serverOptions: {}, pendingServerOptions: {} };
  }

  async applyServerOptions(options: Record<string, string>): Promise<void> {
    await this.call('ApplyServerOptions', { UpdatedServerOptions: options });
  }

  async renameServer(serverName: string): Promise<void> {
    await this.call('RenameServer', { ServerName: serverName });
  }

  async setClientPassword(password: string): Promise<void> {
    await this.call('SetClientPassword', { Password: password });
  }

  async setAutoLoadSessionName(sessionName: string): Promise<void> {
    await this.call('SetAutoLoadSessionName', { SessionName: sessionName });
  }

  /** Connexion par mot de passe (admin ou client). Renvoie un token de session, sans en-tête Authorization. */
  async passwordLogin(password: string, minimumPrivilegeLevel: PrivilegeLevel = 'Administrator'): Promise<string> {
    const r = await this.call(
      'PasswordLogin',
      { MinimumPrivilegeLevel: minimumPrivilegeLevel, Password: password },
      { schema: passwordLoginSchema, token: null },
    );
    if (!r) throw new SatisfactoryResponseError('PasswordLogin without token');
    return r.authenticationToken;
  }

  /** Télécharge une save : réponse fichier (Content-Disposition) ou erreur JSON. */
  async downloadSaveGame(saveName: string): Promise<FileResponse> {
    const res = await this.send(
      {
        headers: this.headers(undefined, { 'Content-Type': 'application/json; charset=utf-8' }),
        body: JSON.stringify({ function: 'DownloadSaveGame', data: { SaveName: saveName } }),
      },
      Math.max(this.timeoutMs, 120_000),
    );
    const disposition = res.headers.get('content-disposition');
    if (!disposition || res.status >= 400) {
      const body = await this.parseJsonBody(res);
      this.throwIfError(res.status, body);
      throw new SatisfactoryResponseError('Response without file for DownloadSaveGame');
    }
    if (!res.body) throw new SatisfactoryResponseError('Empty response body for DownloadSaveGame');
    const len = res.headers.get('content-length');
    return {
      body: res.body as unknown as ReadableStream<Uint8Array>,
      contentType: res.headers.get('content-type') ?? 'application/octet-stream',
      contentDisposition: disposition,
      contentLength: len ? Number(len) : null,
    };
  }

  /** Importe une save (multipart : parts `data`, `saveGameFile`, `_charset_`). */
  async uploadSaveGame(input: UploadSaveGameInput): Promise<void> {
    const envelope = {
      function: 'UploadSaveGame',
      data: {
        SaveName: input.saveName,
        LoadSaveGame: input.loadSaveGame ?? false,
        EnableAdvancedGameSettings: input.enableAdvancedGameSettings ?? false,
      },
    };
    const form = new FormData();
    form.append('data', JSON.stringify(envelope));
    form.append('_charset_', 'utf-8');
    const blob = input.file instanceof Blob ? input.file : new Blob([input.file]);
    form.append('saveGameFile', blob, input.fileName ?? `${input.saveName}.sav`);

    const res = await this.send(
      { headers: this.headers(undefined), body: form },
      Math.max(this.timeoutMs, 300_000),
    );
    await this.handleJsonResponse(res);
  }

  /** Endpoints du mod Ficsit Remote Monitoring via le port API (`{"function":"frm","endpoint":...}`). V3. */
  async frm<T = unknown>(endpoint: string, data?: Record<string, unknown>, frmToken?: string): Promise<T> {
    const res = await this.send(
      {
        headers: this.headers(undefined, {
          'Content-Type': 'application/json; charset=utf-8',
          ...(frmToken ? { 'X-FRM-Authorization': frmToken } : {}),
        }),
        body: JSON.stringify(data ? { function: 'frm', endpoint, data } : { function: 'frm', endpoint }),
      },
      this.timeoutMs,
    );
    const body = await this.parseJsonBody(res);
    this.throwIfError(res.status, body);
    return body as T;
  }
}
