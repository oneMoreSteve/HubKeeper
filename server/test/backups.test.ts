import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { isSafeEntryName, listBackups, openBackup } from '../src/services/backups.js';

async function fixture(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-backups-'));
  await mkdir(path.join(dir, '2026-12-12_19-00-00', 'SaveGames'), { recursive: true });
  await writeFile(path.join(dir, '2026-12-12_19-00-00', 'SaveGames', 'a.sav'), Buffer.alloc(1000, 1));
  await writeFile(path.join(dir, '2026-12-12_19-00-00', 'SaveGames', 'b.sav'), Buffer.alloc(500, 2));
  await writeFile(path.join(dir, 'ancien-backup.zip'), Buffer.alloc(300, 3));
  await writeFile(path.join(dir, '.cache'), 'x');
  return dir;
}

async function collect(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return Buffer.concat(chunks);
}

describe('listBackups', () => {
  it('liste fichiers et dossiers avec taille récursive, sans les fichiers cachés', async () => {
    const r = await listBackups(await fixture());
    expect(r.available).toBe(true);
    expect(r.backups.map((b) => b.name).sort()).toEqual(['2026-12-12_19-00-00', 'ancien-backup.zip']);
    const d = r.backups.find((b) => b.kind === 'dir')!;
    expect(d.size).toBe(1500);
    expect(d.files).toBe(2);
    const f = r.backups.find((b) => b.kind === 'file')!;
    expect(f.size).toBe(300);
  });
  it('signale un dossier absent', async () => {
    const r = await listBackups('/inexistant/backups');
    expect(r.available).toBe(false);
  });
});

describe('openBackup', () => {
  it('renvoie un fichier tel quel', async () => {
    const dir = await fixture();
    const f = (await openBackup(dir, 'ancien-backup.zip'))!;
    expect(f.fileName).toBe('ancien-backup.zip');
    expect(f.size).toBe(300);
    expect((await collect(f.stream)).length).toBe(300);
  });
  it('archive un dossier en tar.gz', async () => {
    const dir = await fixture();
    const f = (await openBackup(dir, '2026-12-12_19-00-00'))!;
    expect(f.fileName).toBe('2026-12-12_19-00-00.tar.gz');
    const tarBytes = gunzipSync(await collect(f.stream));
    const text = tarBytes.toString('latin1');
    expect(text).toContain('2026-12-12_19-00-00/SaveGames/a.sav');
    expect(text).toContain('2026-12-12_19-00-00/SaveGames/b.sav');
  });
  it('refuse les noms dangereux', async () => {
    const dir = await fixture();
    expect(await openBackup(dir, '../etc')).toBeNull();
    expect(await openBackup(dir, 'absent')).toBeNull();
    expect(isSafeEntryName('..')).toBe(false);
    expect(isSafeEntryName('a/b')).toBe(false);
    expect(isSafeEntryName('ok-name_1.zip')).toBe(true);
  });
});
