import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { mockFetch } from './helpers.js';

describe('Frontend statique', () => {
  let app: FastifyInstance;
  let dist: string;

  beforeAll(async () => {
    dist = await mkdtemp(path.join(os.tmpdir(), 'sf-dist-'));
    await mkdir(path.join(dist, 'assets'));
    await writeFile(path.join(dist, 'index.html'), '<!doctype html><script type="module" src="/assets/index-AAA.js"></script>');
    await writeFile(path.join(dist, 'assets', 'index-AAA.js'), 'console.log(1)');
    const config = loadConfig({ SF_HOST: 'h', SF_API_TOKEN: 't', ADMIN_PASSWORD: 'p', SESSION_SECRET: 'une-cle-de-test-assez-longue-123', WEB_DIST: dist, HISTORY_SAMPLE_S: '0', STATE_DIR: await mkdtemp(path.join(os.tmpdir(), 'sf-state-')) });
    const client = new SatisfactoryClient({ host: 'h', token: 't', fetchImpl: mockFetch([]).fetchImpl });
    app = await buildApp(config, { client, tracker: new StatusTracker(1000), logger: false });
    await app.ready();
  });
  afterAll(async () => app.close());

  it('sert index.html en no-cache et les assets en immutable', async () => {
    const index = await app.inject({ method: 'GET', url: '/' });
    expect(index.statusCode).toBe(200);
    expect(index.headers['cache-control']).toBe('no-cache');
    const asset = await app.inject({ method: 'GET', url: '/assets/index-AAA.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');
  });

  it('sert un asset créé après le démarrage (mise à jour sans redémarrage)', async () => {
    await writeFile(path.join(dist, 'assets', 'index-BBB.js'), 'console.log(2)');
    const res = await app.inject({ method: 'GET', url: '/assets/index-BBB.js' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('console.log(2)');
  });

  it('renvoie index.html pour une route SPA et 404 pour un asset absent', async () => {
    const spa = await app.inject({ method: 'GET', url: '/saves' });
    expect(spa.statusCode).toBe(200);
    expect(spa.headers['content-type']).toContain('text/html');
    const missing = await app.inject({ method: 'GET', url: '/assets/index-OLD.js' });
    expect(missing.statusCode).toBe(404);
    const api = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(api.statusCode).toBe(404);
    expect(api.json().error.code).toBe('not_found');
  });
});
