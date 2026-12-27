import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { sniffImage } from '../src/routes/mapBackground.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { mockFetch } from './helpers.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif', 'latin1'), Buffer.alloc(8)]);

describe('fond de carte', () => {
  let app: FastifyInstance;
  let base: string;
  let cookie = '';

  beforeAll(async () => {
    const mods = await mkdtemp(path.join(os.tmpdir(), 'sf-mods-'));
    const frmDir = path.join(mods, 'GameFeatures', 'FicsitRemoteMonitoring', 'www', 'map');
    await mkdir(frmDir, { recursive: true });
    await writeFile(path.join(frmDir, 'map.avif'), AVIF);
    const config = loadConfig({
      SF_HOST: '127.0.0.1', SF_API_TOKEN: 't', ADMIN_PASSWORD: 'motdepasse', SESSION_SECRET: 'une-cle-de-test-assez-longue-123',
      WEB_DIST: '/nonexistent', HISTORY_SAMPLE_S: '0', MODS_DIR: mods, STATE_DIR: await mkdtemp(path.join(os.tmpdir(), 'sf-state-')),
    });
    app = await buildApp(config, { client: new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: mockFetch([]).fetchImpl }), tracker: new StatusTracker(1000), logger: false });
    base = await app.listen({ port: 0, host: '127.0.0.1' });
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'motdepasse' }) });
    cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  });
  afterAll(async () => app.close());

  const meta = async () => (await fetch(`${base}/api/factory/map-background/meta`, { headers: { cookie } })).json();
  const upload = (buf: Buffer, name: string) => {
    const fd = new FormData();
    fd.append('file', new Blob([buf]), name);
    return fetch(`${base}/api/factory/map-background`, { method: 'POST', headers: { cookie }, body: fd });
  };

  it('reconnaît les formats par leurs premiers octets', () => {
    expect(sniffImage(PNG)?.mime).toBe('image/png');
    expect(sniffImage(AVIF)?.mime).toBe('image/avif');
    expect(sniffImage(Buffer.from('<svg>'))).toBeNull();
  });

  it('utilise la carte du mod FRM, puis l’image importée, et accepte un calibrage', async () => {
    expect(await meta()).toMatchObject({ source: 'frm', frmAvailable: true, calibrated: false, bounds: { minX: -324_698, maxY: 375_000 } });
    const img = await fetch(`${base}/api/factory/map-background`, { headers: { cookie } });
    expect(img.headers.get('content-type')).toBe('image/avif');
    expect((await upload(Buffer.from('<svg onload=alert(1)>'), 'x.svg')).status).toBe(415);
    expect((await upload(PNG, 'carte.png')).status).toBe(200);
    expect(await meta()).toMatchObject({ source: 'upload', uploaded: true });
    const bad = await fetch(`${base}/api/factory/map-background/bounds`, { method: 'PUT', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ minX: 0, maxX: 10, minY: 0, maxY: 10 }) });
    expect(bad.status).toBe(400);
    const ok = await fetch(`${base}/api/factory/map-background/bounds`, { method: 'PUT', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ minX: -300_000, maxX: 400_000, minY: -350_000, maxY: 350_000 }) });
    expect(ok.status).toBe(200);
    expect(await meta()).toMatchObject({ calibrated: true, bounds: { minX: -300_000 } });
    expect((await fetch(`${base}/api/factory/map-background`, { method: 'DELETE', headers: { cookie } })).status).toBe(200);
    expect(await meta()).toMatchObject({ source: 'frm', calibrated: true });
  });

  it('refuse sans session', async () => {
    expect((await fetch(`${base}/api/factory/map-background/meta`)).status).toBe(401);
  });
});

describe('icônes du jeu', () => {
  it('sert les icônes du mod FRM, refuse les noms suspects', async () => {
    const { mkdir, mkdtemp, writeFile } = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const { buildApp } = await import('../src/app.js');
    const { loadConfig } = await import('../src/config.js');
    const { SatisfactoryClient } = await import('../src/sfapi/client.js');
    const { StatusTracker } = await import('../src/services/statusTracker.js');
    const { mockFetch } = await import('./helpers.js');
    const mods = await mkdtemp(path.join(os.tmpdir(), 'sf-mods-'));
    const dir = path.join(mods, 'GameFeatures', 'FicsitRemoteMonitoring', 'www', 'map', 'classnamed');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'Desc_OreIron_C.avif'), Buffer.from('avif'));
    const config = loadConfig({ SF_HOST: '127.0.0.1', SF_API_TOKEN: 't', ADMIN_PASSWORD: 'motdepasse', SESSION_SECRET: 'une-cle-de-test-assez-longue-123', WEB_DIST: '/nonexistent', HISTORY_SAMPLE_S: '0', MODS_DIR: mods, STATE_DIR: await mkdtemp(path.join(os.tmpdir(), 'sf-state-')) });
    const app = await buildApp(config, { client: new SatisfactoryClient({ host: '127.0.0.1', token: 't', fetchImpl: mockFetch([]).fetchImpl }), tracker: new StatusTracker(1000), logger: false });
    await app.ready();
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'motdepasse' } });
    const cookie = `sfadmin_session=${login.cookies.find((c) => c.name === 'sfadmin_session')!.value}`;
    expect((await app.inject({ method: 'GET', url: '/api/factory/icons', headers: { cookie } })).json()).toEqual({ available: true, icons: ['Desc_OreIron_C'] });
    const ok = await app.inject({ method: 'GET', url: '/api/factory/icons/Desc_OreIron_C', headers: { cookie } });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toBe('image/avif');
    expect((await app.inject({ method: 'GET', url: '/api/factory/icons/..%2F..%2Fetc', headers: { cookie } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/factory/icons/Desc_Inconnu_C', headers: { cookie } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/factory/icons/Desc_OreIron_C' })).statusCode).toBe(401);
    await app.close();
  });
});
