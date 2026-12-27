import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { keptSecret, SECRET_FILE } from '../src/auth/secret.js';
import { loadConfig } from '../src/config.js';

const template = () => readFile(new URL('../../templates/hubkeeper.xml', import.meta.url), 'utf8');

describe('Unraid template', () => {
  it('starts HubKeeper with its default values, once the address and the token are given', async () => {
    const entries = [...(await template()).matchAll(/<Config ([^>]*)>([^<]*)<\/Config>/g)].map(([, attrs, value]) => ({
      ...Object.fromEntries([...attrs!.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])),
      value: value!,
    })) as (Record<string, string> & { value: string })[];
    // Unraid passes every variable, even the empty ones.
    const env = Object.fromEntries(entries.filter((e) => e.Type === 'Variable').map((e) => [e.Target, e.value]));
    expect(entries.filter((e) => e.Required === 'true' && !e.value).map((e) => e.Target)).toEqual(['SF_HOST', 'SF_API_TOKEN']);
    const config = loadConfig({ ...env, SF_HOST: '192.168.1.10', SF_API_TOKEN: 't' });
    for (const name of Object.keys(env)) expect(name in config || env[name] === '').toBe(true);
    expect(config).toMatchObject({ SF_PORT: 7777, FRM_ENABLED: false, COOKIE_SECURE: false, MODS_DIR: '/data/factorygame/Mods' });
    // Secrets are masked and never filled in.
    for (const e of entries.filter((x) => /TOKEN|WEBHOOK/.test(x.Target!))) expect(e).toMatchObject({ Mask: 'true', value: '' });
  });
});

it('the session key is made once, kept, and readable by its owner only', async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'hk-secret-')), 'state');
  const secret = await keptSecret(dir);
  expect(secret).toMatch(/^[0-9a-f]{64}$/);
  expect(await keptSecret(dir)).toBe(secret);
  expect((await stat(path.join(dir, SECRET_FILE))).mode & 0o777).toBe(0o600);
});
