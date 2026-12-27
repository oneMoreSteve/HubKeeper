import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SessionStore } from '../src/auth/session.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { mockFetch } from './helpers.js';

describe('sessions persistantes', () => {
  it('survivent à un redémarrage, sans identifiant en clair sur disque', async () => {
    const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'sf-sess-')), 'sessions.json');
    const a = new SessionStore({ ttlMs: 60_000, file });
    const id = a.create('u1', { ttlMs: 30 * 86_400_000, persistent: true });
    await a.flush();
    expect(await readFile(file, 'utf8')).not.toContain(id);
    const b = new SessionStore({ ttlMs: 60_000, file });
    await b.load();
    expect(b.userIdOf(id)).toBe('u1');
    b.destroyUser('u1');
    expect(b.userIdOf(id)).toBeNull();
  });

  it('oublie les sessions expirées au chargement', async () => {
    const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'sf-sess-')), 'sessions.json');
    let now = 1_000;
    const a = new SessionStore({ ttlMs: 10, file, now: () => now });
    const id = a.create('u1');
    await a.flush();
    now = 5_000;
    const b = new SessionStore({ ttlMs: 10, file, now: () => now });
    await b.load();
    expect(b.userIdOf(id)).toBeNull();
  });
});

describe('« rester connecté » et joueur lié', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    const config = loadConfig({
      SF_HOST: '127.0.0.1', SF_API_TOKEN: 't', ADMIN_PASSWORD: 'motdepasse', SESSION_SECRET: 'une-cle-de-test-assez-longue-123',
      WEB_DIST: '/nonexistent', HISTORY_SAMPLE_S: '0', STATE_DIR: await mkdtemp(path.join(os.tmpdir(), 'sf-state-')),
    });
    app = await buildApp(config, { client: new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: mockFetch([]).fetchImpl }), tracker: new StatusTracker(1000), logger: false });
    await app.ready();
  });
  afterAll(async () => app.close());

  const login = (remember?: boolean) => app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'motdepasse', ...(remember === undefined ? {} : { remember }) } });

  it('pose un cookie durable seulement si demandé, pour la durée réglée par l’admin', async () => {
    const session = (await login(false)).cookies.find((c) => c.name === 'sfadmin_session')!;
    expect(session.maxAge).toBeUndefined();
    const durable = await login(true);
    const c = durable.cookies.find((x) => x.name === 'sfadmin_session')!;
    expect(c.maxAge).toBe(30 * 86_400);
    const cookie = `sfadmin_session=${c.value}`;
    expect((await app.inject({ method: 'GET', url: '/api/auth/policy' })).json()).toEqual({ rememberDays: 30 });
    expect((await app.inject({ method: 'PUT', url: '/api/auth/policy', headers: { cookie }, payload: { rememberDays: 400 } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/auth/policy', headers: { cookie }, payload: { rememberDays: 7 } })).json()).toEqual({ rememberDays: 7 });
    const c7 = (await login(true)).cookies.find((x) => x.name === 'sfadmin_session')!;
    expect(c7.maxAge).toBe(7 * 86_400);
  });

  it('lie un compte à un joueur', async () => {
    const c = (await login(true)).cookies.find((x) => x.name === 'sfadmin_session')!;
    const cookie = `sfadmin_session=${c.value}`;
    const me = (await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })).json().user;
    const r = await app.inject({ method: 'PATCH', url: `/api/auth/users/${me.id}`, headers: { cookie }, payload: { playerName: 'Joueur1' } });
    expect(r.json().user.playerName).toBe('Joueur1');
    const cleared = await app.inject({ method: 'PATCH', url: `/api/auth/users/${me.id}`, headers: { cookie }, payload: { playerName: null } });
    expect(cleared.json().user.playerName).toBeNull();
  });
});
