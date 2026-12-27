import { Response as UndiciResponse } from 'undici';
import { describe, expect, it } from 'vitest';
import { DockerClient, DockerError, demuxDockerLogs } from '../src/services/docker.js';

function frame(type: 1 | 2, text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const header = Buffer.alloc(8);
  header[0] = type;
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

async function* chunks(...parts: Buffer[]) {
  for (const p of parts) yield new Uint8Array(p);
}
async function all<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe('demuxDockerLogs', () => {
  it('sépare stdout et stderr et recolle les trames coupées', async () => {
    const data = Buffer.concat([frame(1, 'ligne 1\nlig'), frame(1, 'ne 2\n'), frame(2, 'erreur\n')]);
    const lines = await all(demuxDockerLogs(chunks(data.subarray(0, 5), data.subarray(5, 20), data.subarray(20)), false));
    expect(lines).toEqual([
      { stream: 'stdout', text: 'ligne 1' },
      { stream: 'stdout', text: 'ligne 2' },
      { stream: 'stderr', text: 'erreur' },
    ]);
  });
  it('mode TTY : flux brut découpé en lignes, reste final émis', async () => {
    const lines = await all(demuxDockerLogs(chunks(Buffer.from('a\r\nb'), Buffer.from('c')), true));
    expect(lines).toEqual([
      { stream: 'stdout', text: 'a' },
      { stream: 'stdout', text: 'bc' },
    ]);
  });
});

function mockDocker(responses: { status: number; body?: unknown }[]) {
  const calls: { url: string; method: string }[] = [];
  const queue = [...responses];
  const fetchImpl = async (url: string, init?: { method?: string }) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    const r = queue.shift();
    if (!r) throw new Error('ECONNREFUSED');
    return new UndiciResponse(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
  return { client: new DockerClient({ baseUrl: 'http://docker-proxy:2375/', containerName: 'satisfactory-server', fetchImpl: fetchImpl as never }), calls };
}

describe('DockerClient', () => {
  it('inspecte le conteneur et normalise l’état', async () => {
    const { client, calls } = mockDocker([
      {
        status: 200,
        body: {
          Name: '/satisfactory-server',
          Config: { Image: 'robtme/satisfactory-server:latest', Tty: false },
          RestartCount: 2,
          State: { Status: 'running', Running: true, StartedAt: '2026-12-12T18:00:00Z', FinishedAt: '0001-01-01T00:00:00Z', Health: { Status: 'healthy' } },
        },
      },
    ]);
    const s = await client.inspect();
    expect(calls[0]!.url).toBe('http://docker-proxy:2375/containers/satisfactory-server/json');
    expect(s).toMatchObject({ name: 'satisfactory-server', running: true, health: 'healthy', finishedAt: null, restartCount: 2, tty: false });
  });
  it('redémarre via POST /restart', async () => {
    const { client, calls } = mockDocker([{ status: 204 }]);
    await client.restart(10);
    expect(calls[0]).toEqual({ url: 'http://docker-proxy:2375/containers/satisfactory-server/restart?t=10', method: 'POST' });
  });
  it('traduit 403 / 404 / proxy injoignable', async () => {
    const forbidden = mockDocker([{ status: 403 }]);
    await expect(forbidden.client.restart()).rejects.toMatchObject({ code: 'docker_forbidden' });
    const missing = mockDocker([{ status: 404, body: { message: 'No such container' } }]);
    await expect(missing.client.inspect()).rejects.toMatchObject({ code: 'container_not_found' });
    const down = mockDocker([]);
    await expect(down.client.inspect()).rejects.toMatchObject({ code: 'docker_unreachable' });
  });
  it('est désactivé sans DOCKER_PROXY_URL', async () => {
    const client = new DockerClient({ baseUrl: undefined, containerName: 'x' });
    expect(client.enabled).toBe(false);
    const err = await client.inspect().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DockerError);
    expect((err as DockerError).code).toBe('docker_disabled');
  });
});
