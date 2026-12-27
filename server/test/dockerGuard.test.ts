import { mkdtemp } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error module JS sans déclarations de types
import { createGuard, decide } from '../../docker-guard/guard.mjs';

const C = 'satisfactory-server';
const opts = { container: C, maxRestartT: 120 };
const d = (method: string, url: string, headers: Record<string, string> = {}) => decide(method, url, headers, opts);

describe('garde Docker en liste blanche', () => {
  it('autorise uniquement état, logs et redémarrage du conteneur configuré', () => {
    expect(d('GET', `/containers/${C}/json`)).toMatchObject({ ok: true, path: `/containers/${C}/json` });
    expect(d('GET', `/v1.45/containers/${C}/json`)).toMatchObject({ ok: true });
    expect(d('GET', `/containers/${C}/logs?stdout=1&stderr=1&follow=1&tail=200&timestamps=0`)).toMatchObject({ ok: true });
    expect(d('POST', `/containers/${C}/restart?t=10`)).toMatchObject({ ok: true, path: `/containers/${C}/restart?t=10` });
    expect(d('POST', `/containers/${C}/restart`)).toMatchObject({ ok: true });
  });

  it.each([
    ['POST', '/containers/create'],
    ['POST', '/containers/create?name=x'],
    ['POST', `/containers/${C}/exec`],
    ['POST', '/exec/abc/start'],
    ['POST', `/containers/${C}/start`],
    ['POST', `/containers/${C}/stop`],
    ['POST', `/containers/${C}/kill`],
    ['DELETE', `/containers/${C}`],
    ['POST', '/containers/satisfactory-admin/restart'],
    ['GET', '/containers/satisfactory-admin/json'],
    ['GET', '/containers/json'],
    ['GET', '/containers/json?all=1'],
    ['GET', '/images/json'],
    ['POST', '/images/create?fromImage=alpine'],
    ['GET', '/volumes'],
    ['GET', '/networks'],
    ['GET', '/version'],
    ['GET', '/info'],
    ['GET', '/_ping'],
    ['POST', '/build'],
    ['GET', `/containers/${C}/archive?path=/`],
    ['PUT', `/containers/${C}/archive?path=/`],
    ['GET', `/containers/${C}/export`],
    ['POST', `/containers/${C}/update`],
    ['GET', `/containers/${C}/../satisfactory-admin/json`],
    ['GET', `/containers/${C}%2F..%2Fx/json`],
    ['GET', `//containers/${C}/json`],
    ['GET', `/containers/${C}/json?size=1`],
    ['GET', `/containers/${C}/logs?details=1`],
    ['GET', `/containers/${C}/logs?tail=all;rm`],
    ['POST', `/containers/${C}/restart?t=99999`],
    ['POST', `/containers/${C}/restart?signal=KILL`],
    ['POST', `/containers/${C}/restart?t=1&t=2`],
    ['HEAD', `/containers/${C}/json`],
  ])('refuse %s %s', (method, url) => {
    expect(d(method, url).ok).toBe(false);
  });

  it('refuse un corps de requête', () => {
    expect(d('POST', `/containers/${C}/restart`, { 'content-length': '12' }).ok).toBe(false);
    expect(d('POST', `/containers/${C}/restart`, { 'transfer-encoding': 'chunked' }).ok).toBe(false);
  });

  describe('serveur', () => {
    let daemon: http.Server;
    let guard: http.Server;
    let base: string;
    const seen: string[] = [];
    beforeAll(async () => {
      const sock = path.join(await mkdtemp(path.join(os.tmpdir(), 'guard-')), 'docker.sock');
      daemon = http.createServer((req, res) => {
        seen.push(`${req.method} ${req.url}`);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"State":{"Running":true}}');
      });
      await new Promise<void>((r) => daemon.listen(sock, r));
      guard = createGuard({ container: C, socketPath: sock, log: { warn: () => {} } });
      await new Promise<void>((r) => guard.listen(0, '127.0.0.1', r));
      base = `http://127.0.0.1:${(guard.address() as { port: number }).port}`;
    });
    afterAll(async () => {
      guard.close();
      daemon.close();
    });

    it('transmet les routes autorisées et renvoie 403 sans jamais joindre le daemon pour les autres', async () => {
      expect((await fetch(`${base}/containers/${C}/json`)).status).toBe(200);
      expect((await fetch(`${base}/containers/${C}/restart?t=10`, { method: 'POST' })).status).toBe(200);
      expect((await fetch(`${base}/containers/create`, { method: 'POST', body: '{"Image":"alpine"}', headers: { 'Content-Type': 'application/json' } })).status).toBe(403);
      expect((await fetch(`${base}/containers/${C}/exec`, { method: 'POST', body: '{}' })).status).toBe(403);
      expect((await fetch(`${base}/version`)).status).toBe(403);
      expect(seen).toEqual([`GET /containers/${C}/json`, `POST /containers/${C}/restart?t=10`]);
    });
  });
});
