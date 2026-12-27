import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import * as tar from 'tar';

export interface BackupEntry {
  name: string;
  kind: 'file' | 'dir';
  /** Taille totale en octets (récursive pour un dossier). */
  size: number;
  /** Date de dernière modification (ISO). */
  mtime: string;
  /** Nombre de fichiers (dossier) */
  files: number;
}

export interface BackupsListing {
  available: boolean;
  dir: string;
  reason?: string;
  backups: BackupEntry[];
}

/** Nom d'entrée sûr : pas de séparateur, pas de « .. », pas de caractère de contrôle. */
export function isSafeEntryName(name: string): boolean {
  return name.length > 0 && name.length <= 255 && !/[\\/]/.test(name) && name !== '.' && name !== '..' && !/\p{Cc}/u.test(name);
}

async function dirStats(dir: string): Promise<{ size: number; files: number; mtime: number }> {
  let size = 0;
  let files = 0;
  let mtime = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      const sub = await dirStats(p);
      size += sub.size;
      files += sub.files;
      mtime = Math.max(mtime, sub.mtime);
    } else if (e.isFile()) {
      const s = await stat(p);
      size += s.size;
      files += 1;
      mtime = Math.max(mtime, s.mtimeMs);
    }
  }
  return { size, files, mtime };
}

export async function listBackups(dir: string): Promise<BackupsListing> {
  let names: string[];
  try {
    if (!(await stat(dir)).isDirectory()) return { available: false, dir, reason: 'Le chemin des backups n’est pas un dossier', backups: [] };
    names = await readdir(dir);
  } catch {
    return { available: false, dir, reason: 'Dossier des backups introuvable ou non monté', backups: [] };
  }
  const backups: BackupEntry[] = [];
  for (const name of names) {
    if (name.startsWith('.') || !isSafeEntryName(name)) continue;
    const p = path.join(dir, name);
    try {
      const s = await stat(p);
      if (s.isDirectory()) {
        const d = await dirStats(p);
        backups.push({ name, kind: 'dir', size: d.size, files: d.files, mtime: new Date(d.mtime || s.mtimeMs).toISOString() });
      } else if (s.isFile()) {
        backups.push({ name, kind: 'file', size: s.size, files: 1, mtime: s.mtime.toISOString() });
      }
    } catch {
      /* entrée disparue entre-temps */
    }
  }
  backups.sort((a, b) => b.mtime.localeCompare(a.mtime));
  return { available: true, dir, backups };
}

export interface BackupDownload {
  stream: Readable;
  fileName: string;
  contentType: string;
  size: number | null;
}

/** Fichier : flux direct. Dossier : archive .tar.gz générée à la volée. */
export async function openBackup(dir: string, name: string): Promise<BackupDownload | null> {
  if (!isSafeEntryName(name)) return null;
  const p = path.join(dir, name);
  if (path.dirname(p) !== path.resolve(dir)) return null;
  let s;
  try {
    s = await stat(p);
  } catch {
    return null;
  }
  if (s.isFile()) {
    return { stream: createReadStream(p), fileName: name, contentType: 'application/octet-stream', size: s.size };
  }
  if (s.isDirectory()) {
    const stream = tar.create({ gzip: true, cwd: dir, portable: true }, [name]) as unknown as Readable;
    return { stream, fileName: `${name}.tar.gz`, contentType: 'application/gzip', size: null };
  }
  return null;
}
