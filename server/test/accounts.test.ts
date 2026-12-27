import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { UserError, UserStore, hashPassword, verifyPassword } from '../src/auth/users.js';
import { loadConfig } from '../src/config.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { mockFetch } from './helpers.js';

const tmp = (p: string) => mkdtemp(path.join(os.tmpdir(), p));

describe('UserStore', () => {
  it('hache et vérifie les mots de passe', async () => {
    const h = await hashPassword('secret-123');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('secret-123', h)).toBe(true);
    expect(await verifyPassword('autre', h)).toBe(false);
  });

  it('crée l’admin au premier démarrage, persiste sans mot de passe en clair, fichier en 600', async () => {
    const file = path.join(await tmp('sf-users-'), 'users.json');
    const s = new UserStore(file);
    await s.load();
    expect(await s.bootstrap({ username: 'admin', displayName: 'Admin', password: 'p' })).toBe('created');
    expect(await s.bootstrap({ username: 'admin', displayName: 'Admin', password: 'p' })).toBe('unchanged');
    const raw = await readFile(file, 'utf8');
    expect(raw).not.toContain('"p"');
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const s2 = new UserStore(file);
    await s2.load();
    expect(await s2.authenticate('ADMIN', 'p')).toMatchObject({ username: 'admin', role: 'admin' });
  });

  it('sans ADMIN_PASSWORD, demande la création du compte à l’écran', async () => {
    const s = new UserStore(path.join(await tmp('sf-users-'), 'users.json'));
    expect(await s.bootstrap({ username: 'admin', displayName: 'A' })).toBe('setup');
    expect(s.count()).toBe(0);
  });

  it('valide identifiant, mot de passe, unicité, et protège le dernier admin', async () => {
    const s = new UserStore(path.join(await tmp('sf-users-'), 'users.json'));
    await s.bootstrap({ username: 'admin', displayName: 'Admin', password: 'p' });
    await expect(s.create({ username: 'A B', role: 'viewer', password: 'motdepasse' })).rejects.toBeInstanceOf(UserError);
    await expect(s.create({ username: 'lea', role: 'viewer', password: 'court' })).rejects.toMatchObject({ code: 'weak_password' });
    const lea = await s.create({ username: 'Lea', displayName: 'Léa', role: 'viewer', password: 'motdepasse' });
    expect(lea.username).toBe('lea');
    await expect(s.create({ username: 'lea', role: 'viewer', password: 'motdepasse' })).rejects.toMatchObject({ code: 'username_taken' });
    const admin = s.findByUsername('admin')!;
    await expect(s.update(admin.id, { role: 'viewer' })).rejects.toMatchObject({ code: 'last_admin' });
    await expect(s.remove(admin.id)).rejects.toMatchObject({ code: 'last_admin' });
    await s.update(lea.id, { role: 'admin' });
    await s.update(admin.id, { role: 'viewer' });
    expect(s.adminCount()).toBe(1);
  });

  it('ADMIN_RESET réinitialise le mot de passe du compte admin', async () => {
    const s = new UserStore(path.join(await tmp('sf-users-'), 'users.json'));
    await s.bootstrap({ username: 'admin', displayName: 'Admin', password: 'ancien' });
    expect(await s.bootstrap({ username: 'admin', displayName: 'Admin', password: 'nouveau', reset: true })).toBe('reset');
    expect(await s.authenticate('admin', 'nouveau')).not.toBeNull();
    expect(await s.authenticate('admin', 'ancien')).toBeNull();
  });
});

describe('API : rôles admin / lecteur', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const config = loadConfig({
      SF_HOST: '127.0.0.1',
      SF_API_TOKEN: 't',
      ADMIN_PASSWORD: 'motdepasse-admin',
      ADMIN_DISPLAY_NAME: 'Alex',
      LOGIN_MAX_PER_MINUTE: '100',
      SESSION_SECRET: 'une-cle-de-test-assez-longue-123',
      WEB_DIST: '/nonexistent',
      STATE_DIR: await tmp('sf-state-'),
    });
    const client = new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: mockFetch([]).fetchImpl });
    app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
    await app.ready();
  });
  afterAll(async () => app.close());

  async function login(username: string, password: string) {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
    const cookie = res.cookies.find((c) => c.name === 'sfadmin_session');
    const cookies: Record<string, string> = cookie ? { sfadmin_session: cookie.value } : {};
    return { res, cookies };
  }

  it('connexion par identifiant, /me renvoie nom et rôle', async () => {
    const { res, cookies } = await login('admin', 'motdepasse-admin');
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ username: 'admin', displayName: 'Alex', role: 'admin' });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies });
    expect(me.json()).toMatchObject({ authenticated: true, user: { role: 'admin' } });
    expect(JSON.stringify(me.json())).not.toContain('passwordHash');
  });

  it('l’admin crée un compte lecteur ; le lecteur consulte mais ne modifie rien', async () => {
    const admin = await login('admin', 'motdepasse-admin');
    const created = await app.inject({
      method: 'POST',
      url: '/api/auth/users',
      cookies: admin.cookies,
      payload: { username: 'lea', displayName: 'Léa', role: 'viewer', password: 'lecture-seule' },
    });
    expect(created.statusCode).toBe(201);

    const viewer = await login('lea', 'lecture-seule');
    expect(viewer.res.json().user.role).toBe('viewer');

    // lecture autorisée
    expect((await app.inject({ method: 'GET', url: '/api/mods', cookies: viewer.cookies })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/factory/overview', cookies: viewer.cookies })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/settings/idle-pause', cookies: viewer.cookies })).statusCode).toBe(200);

    // actions refusées
    const forbidden = [
      { method: 'POST', url: '/api/saves/save', payload: { saveName: 'x' } },
      { method: 'POST', url: '/api/saves/load', payload: { saveName: 'x' } },
      { method: 'GET', url: '/api/saves/download/x' },
      { method: 'POST', url: '/api/console/run', payload: { command: 'help' } },
      { method: 'POST', url: '/api/server/shutdown', payload: {} },
      { method: 'PUT', url: '/api/settings/options', payload: { options: { 'FG.DSAutoPause': true } } },
      { method: 'PUT', url: '/api/settings/idle-pause', payload: { days: 1 } },
      { method: 'POST', url: '/api/docker/restart', payload: {} },
      { method: 'GET', url: '/api/docker/logs' },
      { method: 'GET', url: '/api/backups/x/download' },
      { method: 'POST', url: '/api/factory/machines/x/enabled', payload: { enabled: true } },
      { method: 'POST', url: '/api/factory/switches/x', payload: { status: true } },
      { method: 'GET', url: '/api/auth/users' },
      { method: 'POST', url: '/api/auth/users', payload: { username: 'x', role: 'admin', password: 'xxxxxxxx' } },
    ] as const;
    for (const r of forbidden) {
      const res = await app.inject({ ...r, cookies: viewer.cookies } as never);
      expect(res.statusCode, `${r.method} ${r.url}`).toBe(403);
      expect(res.json().error.code).toBe('forbidden_role');
    }
  });

  it('chacun a ses préférences : lecteur compris, fusion par clé, sans fuite vers les autres', async () => {
    const admin = await login('admin', 'motdepasse-admin');
    const lea = await login('lea', 'lecture-seule');
    const patch = (cookies: Record<string, string>, payload: object) => app.inject({ method: 'PATCH', url: '/api/auth/prefs', cookies, payload });
    expect((await patch({}, { mapScale: 1 })).statusCode).toBe(401);
    // deux appareils qui enregistrent en même temps ne s'écrasent pas
    const both = await Promise.all([patch(lea.cookies, { mapScale: 1.35, blink: false }), patch(lea.cookies, { hideLayers: ['nodes'] })]);
    expect(both.map((r) => r.statusCode)).toEqual([200, 200]);
    expect((await patch(lea.cookies, { blink: null, welcome: null })).json().prefs).toEqual({ mapScale: 1.35, hideLayers: ['nodes'] });
    for (const bad of [{ mapScale: { a: 1 } }, { 'a.b': 1 }, { player: 'x'.repeat(81) }, []]) expect((await patch(lea.cookies, bad)).statusCode).toBe(400);
    const me = async (cookies: Record<string, string>) => (await app.inject({ method: 'GET', url: '/api/auth/me', cookies })).json().user.prefs;
    expect(await me(lea.cookies)).toEqual({ mapScale: 1.35, hideLayers: ['nodes'] });
    expect(await me(admin.cookies)).toEqual({});
    expect((await app.inject({ method: 'GET', url: '/api/auth/users', cookies: admin.cookies })).body).not.toContain('hideLayers');
  });

  it('chacun change son nom affiché et son mot de passe ; les autres sessions sont fermées', async () => {
    const a = await login('lea', 'lecture-seule');
    const b = await login('lea', 'lecture-seule');
    const rename = await app.inject({ method: 'PATCH', url: '/api/auth/me', cookies: a.cookies, payload: { displayName: 'Léa ✨' } });
    expect(rename.json().user.displayName).toBe('Léa ✨');
    const wrong = await app.inject({ method: 'POST', url: '/api/auth/password', cookies: a.cookies, payload: { currentPassword: 'faux', newPassword: 'nouveau-mdp' } });
    expect(wrong.json().error.code).toBe('wrong_current_password');
    const ok = await app.inject({ method: 'POST', url: '/api/auth/password', cookies: a.cookies, payload: { currentPassword: 'lecture-seule', newPassword: 'nouveau-mdp' } });
    expect(ok.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/mods', cookies: a.cookies })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/mods', cookies: b.cookies })).statusCode).toBe(401);
    expect((await login('lea', 'nouveau-mdp')).res.statusCode).toBe(200);
  });

  it('un changement de rôle s’applique immédiatement ; on ne peut pas se supprimer soi-même', async () => {
    const admin = await login('admin', 'motdepasse-admin');
    const viewer = await login('lea', 'nouveau-mdp');
    const list = await app.inject({ method: 'GET', url: '/api/auth/users', cookies: admin.cookies });
    const users = list.json().users as { id: string; username: string }[];
    const lea = users.find((u) => u.username === 'lea')!;
    const me = users.find((u) => u.username === 'admin')!;
    await app.inject({ method: 'PATCH', url: `/api/auth/users/${lea.id}`, cookies: admin.cookies, payload: { role: 'admin' } });
    expect((await app.inject({ method: 'GET', url: '/api/auth/users', cookies: viewer.cookies })).statusCode).toBe(200);
    const self = await app.inject({ method: 'DELETE', url: `/api/auth/users/${me.id}`, cookies: admin.cookies });
    expect(self.json().error.code).toBe('cannot_delete_self');
    const del = await app.inject({ method: 'DELETE', url: `/api/auth/users/${lea.id}`, cookies: admin.cookies });
    expect(del.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/mods', cookies: viewer.cookies })).statusCode).toBe(401);
  });
});

describe('mot de passe faible', () => {
  it('repère les mots de passe faibles', async () => {
    const { isWeakPassword } = await import('../src/auth/users.js');
    for (const pw of ['test1234', 'motdepasse2024', 'azertyuiop12', 'aaaaaaaaaaaaaa', 'abcdefghijkl', '123456789012', 'admin-admin!!', 'satisfactory99']) expect(isWeakPassword(pw, 'admin'), pw).toBe(true);
    for (const pw of ['Rail-Vert-Cuivre-42', 'quatre mots pas courants du tout', 'h7#Kq2!mWz9@pL']) expect(isWeakPassword(pw, 'admin'), pw).toBe(false);
  });

  it('signale le mot de passe faible à la connexion puis l’efface après changement', async () => {
    const { mkdtemp } = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const { UserStore } = await import('../src/auth/users.js');
    const store = new UserStore(path.join(await mkdtemp(path.join(os.tmpdir(), 'sf-users-')), 'users.json'));
    await store.load();
    await store.bootstrap({ username: 'admin', displayName: 'Admin', password: 'test1234' });
    const u = await store.authenticate('admin', 'test1234');
    expect(u!.weakPassword).toBe(true);
    await store.update(u!.id, { password: 'Rail-Vert-Cuivre-42' });
    expect((await store.authenticate('admin', 'Rail-Vert-Cuivre-42'))!.weakPassword).toBe(false);
  });
});
