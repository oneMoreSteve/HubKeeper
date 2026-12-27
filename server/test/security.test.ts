import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { Notifier } from '../src/services/notifier.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { mockFetch } from './helpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

async function start(env: Record<string, string> = {}, dir?: string) {
  const config = loadConfig({
    SF_HOST: '127.0.0.1',
    SF_API_TOKEN: 't',
    SESSION_SECRET: 'a-long-enough-test-key-123',
    ADMIN_PASSWORD: 'a-good-password',
    WEB_DIST: '/nonexistent',
    HISTORY_SAMPLE_S: '0',
    STATE_DIR: dir ?? (await mkdtemp(path.join(os.tmpdir(), 'hk-security-'))),
    ...env,
  });
  const game = mockFetch([{ status: 204 }, { status: 204 }]);
  const client = new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: game.fetchImpl });
  const app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
  await app.ready();
  apps.push(app);
  const login = async (password = 'a-good-password') => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password } });
    return r.cookies.find((c) => c.name === 'sfadmin_session')?.value ?? '';
  };
  const shutdown = async (cookie: string, headers: Record<string, string>) =>
    (await app.inject({ method: 'POST', url: '/api/server/shutdown', headers: { host: 'nas:3080', ...headers }, cookies: { sfadmin_session: cookie } })).statusCode;
  return { app, game, login, shutdown };
}

describe('Requests coming from another page', () => {
  it('are refused, even from another port of the same machine', async () => {
    const { game, login, shutdown } = await start();
    const cookie = await login();
    expect(await shutdown(cookie, { origin: 'http://nas:8080' })).toBe(403);
    expect(await shutdown(cookie, { origin: 'https://evil.example' })).toBe(403);
    expect(await shutdown(cookie, { origin: 'null' })).toBe(403);
    expect(await shutdown(cookie, { origin: 'http://nas:3080', 'sec-fetch-site': 'same-site' })).toBe(403);
    expect(game.calls).toHaveLength(0);
  });

  it('HubKeeper itself, scripts and reverse proxies still work', async () => {
    const { login, shutdown } = await start({ PUBLIC_URL: 'https://hub.example.org' });
    const cookie = await login();
    expect(await shutdown(cookie, { origin: 'http://nas:3080' })).toBe(200);
    expect(await shutdown(cookie, {})).toBe(200);
    // Past this point the fake game has no answer left: anything but 403 means the request went through.
    expect(await shutdown(cookie, { origin: 'https://hub.example.org' })).not.toBe(403);
    expect(await shutdown(cookie, { origin: 'https://other.example', 'x-forwarded-host': 'other.example' })).not.toBe(403);
    expect(await shutdown(cookie, { origin: 'https://proxied.example', 'sec-fetch-site': 'same-origin' })).not.toBe(403);
  });
});

it('sends the security headers on every answer', async () => {
  const { app } = await start();
  for (const url of ['/api/health', '/api/nope', '/api/server/status']) {
    const { headers } = await app.inject({ method: 'GET', url });
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('no-referrer');
  }
});

it('limits the attempts on the current password', async () => {
  const { app, login } = await start({ LOGIN_MAX_PER_MINUTE: '2' });
  const cookies = { sfadmin_session: await login() };
  const attempt = async () => (await app.inject({ method: 'POST', url: '/api/auth/password', cookies, payload: { currentPassword: 'wrong', newPassword: 'another-password' } })).statusCode;
  expect([await attempt(), await attempt(), await attempt()]).toEqual([400, 400, 429]);
});

it('resetting the administrator password signs out the sessions already open', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hk-security-'));
  const first = await start({}, dir);
  const cookie = await first.login();
  await first.app.close();
  const again = await start({ ADMIN_RESET: 'true', ADMIN_PASSWORD: 'a-new-password' }, dir);
  const me = await again.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sfadmin_session: cookie } });
  expect(me.json().authenticated).toBe(false);
  expect(await again.login('a-new-password')).not.toBe('');
});

it('a player name cannot ping a whole Discord channel', () => {
  const n = new Notifier({ webhookUrl: 'https://discord.com/api/webhooks/1/abc' });
  const { body } = n.buildRequest({ title: '@everyone is low on health', message: '', level: 'warning', at: '' });
  expect(JSON.parse(body).allowed_mentions).toEqual({ parse: [] });
});
