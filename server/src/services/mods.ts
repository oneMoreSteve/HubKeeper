import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export interface ModInfo {
  /** Nom du dossier (identifiant du mod, ex. FicsitRemoteMonitoring). */
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  /** Vrai si le mod doit aussi être installé côté client (RequiredOnRemote). */
  requiredOnRemote: boolean | null;
  semVersion: string | null;
  uplugin: string;
}

export interface ModsListing {
  available: boolean;
  dir: string;
  reason?: string;
  mods: ModInfo[];
}

interface UPlugin {
  FriendlyName?: string;
  VersionName?: string;
  SemVersion?: string;
  Description?: string;
  CreatedBy?: string;
  RequiredOnRemote?: boolean;
}

/** Lit `<dir>/<Mod>/<Mod>.uplugin` (ou le premier .uplugin du dossier) pour chaque sous-dossier. */
export async function listMods(dir: string): Promise<ModsListing> {
  let entries: string[];
  try {
    const s = await stat(dir);
    if (!s.isDirectory()) return { available: false, dir, reason: 'Le chemin des mods n’est pas un dossier', mods: [] };
    entries = await readdir(dir);
  } catch {
    // Le dossier Mods n'existe que si un mod a été installé : si son parent est bien monté,
    // c'est simplement un serveur sans mod.
    try {
      if ((await stat(path.dirname(dir))).isDirectory()) return { available: true, dir, mods: [] };
    } catch {
      /* parent absent : vrai problème de montage */
    }
    return { available: false, dir, reason: 'Dossier des mods introuvable ou non monté', mods: [] };
  }

  const mods: ModInfo[] = [];
  for (const entry of entries.sort((a, b) => a.localeCompare(b))) {
    const modDir = path.join(dir, entry);
    let files: string[];
    try {
      if (!(await stat(modDir)).isDirectory()) continue;
      files = await readdir(modDir);
    } catch {
      continue;
    }
    const preferred = files.find((f) => f.toLowerCase() === `${entry.toLowerCase()}.uplugin`);
    const upluginFile = preferred ?? files.find((f) => f.toLowerCase().endsWith('.uplugin'));
    if (!upluginFile) continue;
    let meta: UPlugin = {};
    try {
      const raw = await readFile(path.join(modDir, upluginFile), 'utf8');
      meta = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw) as UPlugin;
    } catch {
      mods.push({ id: entry, name: entry, version: '?', description: 'Fichier .uplugin illisible', author: '', requiredOnRemote: null, semVersion: null, uplugin: upluginFile });
      continue;
    }
    mods.push({
      id: entry,
      name: meta.FriendlyName?.trim() || entry,
      version: meta.SemVersion?.trim() || meta.VersionName?.trim() || '?',
      description: meta.Description?.trim() ?? '',
      author: meta.CreatedBy?.trim() ?? '',
      requiredOnRemote: typeof meta.RequiredOnRemote === 'boolean' ? meta.RequiredOnRemote : null,
      semVersion: meta.SemVersion?.trim() ?? null,
      uplugin: upluginFile,
    });
  }
  return { available: true, dir, mods };
}
