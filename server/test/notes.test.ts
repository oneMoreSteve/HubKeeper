import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { NotesStore } from '../src/services/notes.js';
import { mockFetch } from './helpers.js';

const tmp = (p: string) => mkdtemp(path.join(os.tmpdir(), p));

describe('repères partagés sur la carte', () => {
  let app: FastifyInstance;
  let stateDir: string;

  beforeAll(async () => {
    stateDir = await tmp('sf-notes-');
    const config = loadConfig({ SF_HOST: '127.0.0.1', SF_API_TOKEN: 't', ADMIN_PASSWORD: 'motdepasse-admin', LOGIN_MAX_PER_MINUTE: '100', SESSION_SECRET: 'une-cle-de-test-assez-longue-123', WEB_DIST: '/nonexistent', STATE_DIR: stateDir });
    const client = new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: mockFetch([]).fetchImpl });
    app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
    await app.ready();
  });
  afterAll(async () => app.close());

  async function login(username: string, password: string) {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
    const cookie = res.cookies.find((c) => c.name === 'sfadmin_session')!;
    return { sfadmin_session: cookie.value };
  }

  it('tout compte ajoute un repère ; seuls l’auteur et l’admin le suppriment', async () => {
    const admin = await login('admin', 'motdepasse-admin');
    await app.inject({ method: 'POST', url: '/api/auth/users', cookies: admin, payload: { username: 'lea', displayName: 'Léa', role: 'viewer', password: 'lecture-seule' } });
    await app.inject({ method: 'POST', url: '/api/auth/users', cookies: admin, payload: { username: 'max', displayName: 'Max', role: 'viewer', password: 'lecture-seule' } });
    const lea = await login('lea', 'lecture-seule');
    const max = await login('max', 'lecture-seule');

    expect((await app.inject({ method: 'GET', url: '/api/factory/notes' })).statusCode).toBe(401);
    const bad = await app.inject({ method: 'POST', url: '/api/factory/notes', cookies: lea, payload: { kind: 'build', text: '', x: 1, y: 2 } });
    expect(bad.statusCode).toBe(400);
    const created = await app.inject({ method: 'POST', url: '/api/factory/notes', cookies: lea, payload: { kind: 'deposit', text: 'Fer pur à exploiter', x: 1000.4, y: -2000, z: 300 } });
    expect(created.statusCode).toBe(200);
    const note = created.json().note;
    expect(note).toMatchObject({ kind: 'deposit', text: 'Fer pur à exploiter', x: 1000, y: -2000, z: 300, author: 'lea', authorName: 'Léa' });

    const list = await app.inject({ method: 'GET', url: '/api/factory/notes', cookies: max });
    expect(list.json().notes).toHaveLength(1);

    expect((await app.inject({ method: 'DELETE', url: `/api/factory/notes/${note.id}`, cookies: max })).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: `/api/factory/notes/${note.id}`, cookies: lea })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/api/factory/notes/${note.id}`, cookies: admin })).statusCode).toBe(404);

    const again = await app.inject({ method: 'POST', url: '/api/factory/notes', cookies: max, payload: { kind: 'danger', text: 'Nid de stingers', x: 0, y: 0 } });
    expect((await app.inject({ method: 'DELETE', url: `/api/factory/notes/${again.json().note.id}`, cookies: admin })).statusCode).toBe(200);
  });

  it('persiste les repères', async () => {
    const s = new NotesStore(path.join(await tmp('sf-notes2-'), 'notes.json'));
    s.add({ kind: 'info', text: 'a', x: 1, y: 2, z: null, author: 'a', authorName: 'A' });
    await s.save();
    const again = new NotesStore((s as unknown as { file: string }).file);
    await again.load();
    expect(again.list().map((n) => n.text)).toEqual(['a']);
  });
});
