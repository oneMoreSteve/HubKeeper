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

describe('API HTTP (auth + proxy)', () => {
  let app: FastifyInstance;
  const fetchQueue = mockFetch([
    { json: { data: { health: 'healthy' } } },
    { json: { data: { serverGameState: { activeSessionName: 'S', isGameRunning: true } } } },
    { json: { errorCode: 'save_game_failed', errorMessage: 'Disque plein' } },
  ]);

  beforeAll(async () => {
    const config = loadConfig({
      SF_HOST: '127.0.0.1',
      SF_API_TOKEN: 't',
      ADMIN_PASSWORD: 'motdepasse',
      SESSION_SECRET: 'une-cle-de-test-assez-longue-123',
      WEB_DIST: '/nonexistent',
      HISTORY_SAMPLE_S: '0', STATE_DIR: await mkdtemp(path.join(os.tmpdir(), 'sf-state-')),
    });
    const client = new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: fetchQueue.fetchImpl });
    app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
    await app.ready();
  });
  afterAll(async () => app.close());

  it('refuse les routes protégées sans session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/server/status' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('unauthenticated');
  });

  it('refuse un mauvais mot de passe', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'faux' } });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('invalid_credentials');
  });

  it('connecte, pose un cookie httpOnly signé, puis sert le statut', async () => {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'motdepasse' } });
    expect(login.statusCode).toBe(200);
    const cookie = login.cookies.find((c) => c.name === 'sfadmin_session');
    expect(cookie).toBeDefined();
    expect(cookie!.httpOnly).toBe(true);

    const status = await app.inject({ method: 'GET', url: '/api/server/status', cookies: { sfadmin_session: cookie!.value } });
    expect(status.statusCode).toBe(200);
    expect(status.json().status).toBe('online');
    expect(status.json().state.activeSessionName).toBe('S');

    const save = await app.inject({ method: 'POST', url: '/api/saves/save', payload: { saveName: 'x' }, cookies: { sfadmin_session: cookie!.value } });
    expect(save.statusCode).toBe(400);
    expect(save.json().error).toMatchObject({ code: 'save_game_failed', message: 'Disque plein', source: 'game_api' });

    const bad = await app.inject({ method: 'POST', url: '/api/saves/save', payload: { saveName: '../etc' }, cookies: { sfadmin_session: cookie!.value } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('bad_request');

    const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', cookies: { sfadmin_session: cookie!.value } });
    expect(logout.statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: '/api/server/status', cookies: { sfadmin_session: cookie!.value } });
    expect(after.statusCode).toBe(401);
  });

  it('rejette un cookie forgé', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sfadmin_session: 'forged.signature' } });
    expect(res.json().authenticated).toBe(false);
  });

  it('expose /api/health sans authentification', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
  });
});
