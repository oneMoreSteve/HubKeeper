import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { listMods } from '../src/services/mods.js';

async function fixture(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-mods-'));
  await mkdir(path.join(dir, 'SML'));
  await writeFile(path.join(dir, 'SML', 'SML.uplugin'), JSON.stringify({ FriendlyName: 'Satisfactory Mod Loader', SemVersion: '3.11.1', VersionName: '3.11.1', CreatedBy: 'SMR', RequiredOnRemote: true }));
  await mkdir(path.join(dir, 'FicsitRemoteMonitoring'));
  await writeFile(path.join(dir, 'FicsitRemoteMonitoring', 'FicsitRemoteMonitoring.uplugin'), '﻿' + JSON.stringify({ FriendlyName: 'Ficsit Remote Monitoring', VersionName: '1.1.0', Description: 'Monitoring', CreatedBy: 'porisius', RequiredOnRemote: false }));
  await mkdir(path.join(dir, 'Broken'));
  await writeFile(path.join(dir, 'Broken', 'Broken.uplugin'), '{ pas du json');
  await mkdir(path.join(dir, 'NoPlugin'));
  await writeFile(path.join(dir, 'README.txt'), 'ignore');
  return dir;
}

describe('listMods', () => {
  it('lit nom, version et auteur depuis les .uplugin, ignore le reste', async () => {
    const r = await listMods(await fixture());
    expect(r.available).toBe(true);
    expect(r.mods.map((m) => m.id)).toEqual(['Broken', 'FicsitRemoteMonitoring', 'SML']);
    const frm = r.mods.find((m) => m.id === 'FicsitRemoteMonitoring')!;
    expect(frm).toMatchObject({ name: 'Ficsit Remote Monitoring', version: '1.1.0', author: 'porisius', requiredOnRemote: false });
    const sml = r.mods.find((m) => m.id === 'SML')!;
    expect(sml.version).toBe('3.11.1');
    expect(sml.requiredOnRemote).toBe(true);
    expect(r.mods.find((m) => m.id === 'Broken')!.version).toBe('?');
  });

  it('signale un dossier absent sans planter', async () => {
    const r = await listMods('/chemin/inexistant/mods');
    expect(r.available).toBe(false);
    expect(r.mods).toEqual([]);
    expect(r.reason).toMatch(/introuvable/);
  });

  it('serveur sans mod : parent présent mais pas de dossier Mods', async () => {
    const parent = await mkdtemp(path.join(os.tmpdir(), 'sf-fg-'));
    const r = await listMods(path.join(parent, 'Mods'));
    expect(r.available).toBe(true);
    expect(r.mods).toEqual([]);
  });
});
