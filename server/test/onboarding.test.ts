import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { InviteStore } from '../src/auth/invites.js';
import { SETUP_FILE, SetupCode } from '../src/auth/setup.js';
import { loadConfig } from '../src/config.js';
import { Notifier } from '../src/services/notifier.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { mockFetch } from './helpers.js';

const tmp = () => mkdtemp(path.join(os.tmpdir(), 'hk-onboarding-'));
const apps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

async function start(dir: string, env: Record<string, string> = {}) {
  const config = loadConfig({ SF_HOST: '127.0.0.1', SF_API_TOKEN: 't', SESSION_SECRET: 'a-long-enough-test-key-123', WEB_DIST: '/nonexistent', STATE_DIR: dir, LOGIN_MAX_PER_MINUTE: '100', ...env });
  const client = new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: mockFetch([]).fetchImpl });
  const app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
  await app.ready();
  apps.push(app);
  const call = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, cookie?: string) => {
    const r = await app.inject({ method, url, ...(payload ? { payload } : {}), ...(cookie ? { cookies: { sfadmin_session: cookie } } : {}) });
    return { status: r.statusCode, body: r.json(), cookie: r.cookies.find((c) => c.name === 'sfadmin_session')?.value };
  };
  return { app, call };
}
const codeOf = (dir: string) => readFile(path.join(dir, SETUP_FILE), 'utf8');

describe('First start', () => {
  it('creates the administrator with the code, once', async () => {
    const dir = await tmp();
    const { call } = await start(dir);
    expect((await call('GET', '/api/auth/me')).body).toEqual({ authenticated: false, user: null, setup: true });
    const code = await codeOf(dir);
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}\n$/);
    expect((await stat(path.join(dir, SETUP_FILE))).mode & 0o777).toBe(0o600);

    const account = { username: 'boss', displayName: 'Boss', password: 'a-good-password' };
    expect((await call('POST', '/api/auth/setup/check', { code: 'AAAA-AAAA' })).status).toBe(403);
    expect((await call('POST', '/api/auth/setup/check', { code })).status).toBe(200);
    expect((await call('POST', '/api/auth/setup', { ...account, code: 'AAAA-AAAA' })).status).toBe(403);
    expect((await call('POST', '/api/auth/setup', { ...account, code, password: 'short' })).body.error.code).toBe('weak_password');
    const ok = await call('POST', '/api/auth/setup', { ...account, code: ` ${code.toLowerCase().replace('-', ' ')}` });
    expect(ok.body.user).toMatchObject({ username: 'boss', role: 'admin', prefs: { welcome: true } });
    expect((await call('GET', '/api/auth/me', undefined, ok.cookie)).body).not.toHaveProperty('setup');
    expect((await call('POST', '/api/auth/setup', { ...account, username: 'other', code })).status).toBe(409);
    await expect(codeOf(dir)).rejects.toThrow();
  });

  it('two simultaneous requests create a single administrator', async () => {
    const dir = await tmp();
    const { app, call } = await start(dir);
    const code = await codeOf(dir);
    const r = await Promise.all(['one', 'two'].map((username) => call('POST', '/api/auth/setup', { username, password: 'a-good-password', code })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(app.users.count()).toBe(1);
  });

  it('limits the attempts', async () => {
    const { call } = await start(await tmp(), { LOGIN_MAX_PER_MINUTE: '3' });
    const tries = [];
    for (let i = 0; i < 4; i++) tries.push((await call('POST', '/api/auth/setup', { username: 'x1', password: 'a-good-password', code: 'AAAA-AAAA' })).status);
    expect(tries).toEqual([403, 403, 403, 429]);
  });

  it('keeps the same code after a restart, and none with ADMIN_PASSWORD', async () => {
    const dir = await tmp();
    expect(await new SetupCode(dir).open()).toBe(await new SetupCode(dir).open());
    const other = await tmp();
    const { call } = await start(other, { ADMIN_PASSWORD: 'a-good-password' });
    expect((await call('GET', '/api/auth/me')).body).toEqual({ authenticated: false, user: null });
    expect((await call('POST', '/api/auth/setup', { username: 'x1', password: 'a-good-password', code: '' })).status).toBe(409);
  });

  it('sends no outside notification until the administrator exists', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 204 }));
    const n = new Notifier({ webhookUrl: 'https://example.org/hook', format: 'json', fetchImpl: fetchImpl as never });
    n.muted = () => true;
    expect(await n.send({ title: 'a', message: 'b', level: 'warning', at: new Date().toISOString(), key: 'k' })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('Invitations', () => {
  async function withAdmin() {
    const dir = await tmp();
    const s = await start(dir, { ADMIN_PASSWORD: 'a-good-password' });
    const admin = (await s.call('POST', '/api/auth/login', { username: 'admin', password: 'a-good-password' })).cookie!;
    return { ...s, dir, admin };
  }

  it('one link, one viewer account', async () => {
    const { call, dir, admin } = await withAdmin();
    const made = await call('POST', '/api/auth/invites', { name: 'Robin', playerName: 'RobinSF' }, admin);
    expect(made.status).toBe(201);
    const { token } = made.body;
    expect(await readFile(path.join(dir, 'invites.json'), 'utf8')).not.toContain(token);
    expect(JSON.stringify((await call('GET', '/api/auth/invites', undefined, admin)).body)).not.toContain(token);
    expect((await call('POST', '/api/auth/invites/check', { token })).body).toEqual({ name: 'Robin' });

    // Identifiant déjà pris : l'invitation reste utilisable.
    expect((await call('POST', '/api/auth/invites/accept', { token, username: 'admin', password: 'a-good-password' })).status).toBe(409);
    const ok = await call('POST', '/api/auth/invites/accept', { token, username: 'robin', password: 'a-good-password', role: 'admin' });
    expect(ok.body.user).toMatchObject({ username: 'robin', displayName: 'Robin', role: 'viewer', playerName: 'RobinSF' });
    expect((await call('GET', '/api/auth/users', undefined, ok.cookie)).status).toBe(403);
    expect((await call('POST', '/api/auth/invites', { name: 'X' }, ok.cookie)).status).toBe(403);
    expect((await call('POST', '/api/auth/invites/check', { token })).status).toBe(404);
    expect((await call('POST', '/api/auth/invites/accept', { token, username: 'again', password: 'a-good-password' })).status).toBe(404);
  });

  it('can be cancelled, and requires an administrator', async () => {
    const { call, admin } = await withAdmin();
    expect((await call('POST', '/api/auth/invites', { name: 'X' })).status).toBe(401);
    const { invite, token } = (await call('POST', '/api/auth/invites', { name: 'Sam' }, admin)).body;
    expect((await call('DELETE', `/api/auth/invites/${invite.id}`, undefined, admin)).status).toBe(200);
    expect((await call('POST', '/api/auth/invites/check', { token })).status).toBe(404);
  });

  it('expires after a week and survives a restart', async () => {
    let now = Date.now();
    const file = path.join(await tmp(), 'invites.json');
    const a = new InviteStore(file, () => now);
    const { token } = await a.create('Kim');
    const b = new InviteStore(file, () => now);
    await b.load();
    expect(b.find(token)?.name).toBe('Kim');
    now += 7 * 86_400_000 + 1;
    expect(b.find(token)).toBeNull();
    await expect(b.use(token, async () => 1)).rejects.toMatchObject({ code: 'invite_invalid' });
  });

  it('two people at once: only one account', async () => {
    const { app, call, admin } = await withAdmin();
    const { token } = (await call('POST', '/api/auth/invites', { name: 'Duo' }, admin)).body;
    const r = await Promise.all(['duo1', 'duo2'].map((username) => call('POST', '/api/auth/invites/accept', { token, username, password: 'a-good-password' })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 404]);
    expect(app.users.count()).toBe(2);
  });
});
