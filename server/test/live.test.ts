import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { mockFetch } from './helpers.js';

describe('flux en direct (SSE)', () => {
  let app: FastifyInstance;
  let base: string;

  beforeAll(async () => {
    const config = loadConfig({
      SF_HOST: '127.0.0.1',
      SF_API_TOKEN: 't',
      ADMIN_PASSWORD: 'motdepasse',
      SESSION_SECRET: 'une-cle-de-test-assez-longue-123',
      WEB_DIST: '/nonexistent',
      HISTORY_SAMPLE_S: '0',
      STATE_DIR: await mkdtemp(path.join(os.tmpdir(), 'sf-state-')),
    });
    const client = new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: mockFetch([]).fetchImpl });
    app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
    base = await app.listen({ port: 0, host: '127.0.0.1' });
  });
  afterAll(async () => app.close());

  it('flux des joueurs : refusé sans session, indisponible sans le mod', async () => {
    expect((await fetch(`${base}/api/live/players`)).status).toBe(401);
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'motdepasse' }) });
    const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    expect((await fetch(`${base}/api/live/players`, { headers: { cookie } })).status).toBe(503);
  });

  it('refuse sans session', async () => {
    const res = await fetch(`${base}/api/live`);
    expect(res.status).toBe(401);
  });

  it('envoie la vue d’ensemble puis les nouvelles entrées du journal', async () => {
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'motdepasse' }) });
    const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/live`, { headers: { cookie }, signal: ctrl.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const until = async (re: RegExp) => {
      while (!re.test(buf)) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value);
      }
      return re.test(buf);
    };
    expect(await until(/event: hello\ndata: \{"boot":"[^"]+","starts":0\}/)).toBe(true);
    expect(await until(/event: overview\ndata: \{"availability":"disabled"/)).toBe(true);
    app.journal.add({ kind: 'note', level: 'info', title: 'Test direct' } as never);
    expect(await until(/event: journal\ndata: .*Test direct/)).toBe(true);
    ctrl.abort();
  });

  it('s’arrête tout de suite même avec un écran connecté', async () => {
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'motdepasse' }) });
    const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const res = await fetch(`${base}/api/live`, { headers: { cookie } });
    const gone = res.text().then(() => 'fini', () => 'coupé');
    await app.close();
    expect(['fini', 'coupé']).toContain(await gone);
  }, 3_000);
});
