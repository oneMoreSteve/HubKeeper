import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { computeStatus } from '../src/routes/status.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { mockFetch, type MockResponseSpec } from './helpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

/** What the real game answers when the token is wrong, whatever the function. */
const refused: MockResponseSpec = { status: 401, json: { errorCode: 'invalid_token', errorMessage: 'Token is malformed' } };

describe('A token refused by the game', () => {
  it('does not make the server look offline', async () => {
    const game = mockFetch([{ json: { data: { health: 'healthy' } } }, refused]);
    const s = await computeStatus(new SatisfactoryClient({ host: 'h', token: 'bad', fetchImpl: game.fetchImpl }), new StatusTracker(1000), 500);
    // The health check needs no token, and the game refuses it when a wrong one comes along.
    expect(game.calls[0]?.headers.authorization).toBeUndefined();
    expect(s.status).toBe('online');
    expect(s.state).toBeNull();
    expect(s.error?.code).toBe('game_token_refused');
  });

  it('never looks like an expired HubKeeper session', async () => {
    const config = loadConfig({
      SF_HOST: '127.0.0.1',
      SF_API_TOKEN: 'bad',
      SESSION_SECRET: 'a-long-enough-test-key-123',
      ADMIN_PASSWORD: 'a-good-password',
      WEB_DIST: '/nonexistent',
      HISTORY_SAMPLE_S: '0',
      STATE_DIR: await mkdtemp(path.join(os.tmpdir(), 'hk-token-')),
    });
    const game = mockFetch([refused, { status: 401, text: '' }]);
    const client = new SatisfactoryClient({ host: '127.0.0.1', token: 'bad', fetchImpl: game.fetchImpl });
    const app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
    await app.ready();
    apps.push(app);
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'a-good-password' } });
    const cookies = { sfadmin_session: login.cookies.find((c) => c.name === 'sfadmin_session')?.value ?? '' };
    for (const url of ['/api/saves/sessions', '/api/saves/sessions']) {
      const res = await app.inject({ method: 'GET', url, cookies });
      expect(res.statusCode).toBe(502);
      expect(res.json().error.code).toBe('game_token_refused');
    }
  });
});
