import multipart from '@fastify/multipart';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import { WORLD } from '../frm/map.js';
import { errorBody } from '../errors.js';

/**
 * Fond de la carte de l'usine. Aucun visuel du jeu n'est livré avec le portail :
 *  1. image importée par l'administrateur (capture de sa carte, etc.), conservée dans STATE_DIR ;
 *  2. sinon, la carte que le mod Ficsit Remote Monitoring installe sur le serveur
 *     (Mods/…/FicsitRemoteMonitoring/www/map/map.avif), lue en lecture seule.
 * Les bornes (coordonnées du monde des bords de l'image) sont réglables pour le calibrage.
 */

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}
interface Meta {
  file: string;
  mime: string;
  bounds: Bounds | null;
  updatedAt: string;
}

const MAX_BYTES = 30 * 1024 * 1024;
const FRM_MAP = ['GameFeatures', 'FicsitRemoteMonitoring', 'www', 'map', 'map.avif'];
/** Bornes utilisées par la carte FRM (identiques aux limites du monde). */
export const DEFAULT_BOUNDS: Bounds = { ...WORLD };

/** Type d'image d'après ses premiers octets (on ne fait pas confiance au nom ni à l'en-tête). */
export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (buf.length >= 12 && buf.toString('latin1', 4, 8) === 'ftyp' && /^avi[fs]$/.test(buf.toString('latin1', 8, 12))) return { mime: 'image/avif', ext: 'avif' };
  return null;
}

const boundsBody = z
  .object({
    minX: z.number().finite(),
    maxX: z.number().finite(),
    minY: z.number().finite(),
    maxY: z.number().finite(),
  })
  .refine((b) => b.maxX - b.minX >= 1_000 && b.maxY - b.minY >= 1_000, 'Bornes incohérentes')
  .or(z.object({ reset: z.literal(true) }));

export default async function mapBackgroundRoutes(app: FastifyInstance, opts: { config: Config }) {
  const dir = path.join(opts.config.stateDir, 'map');
  const metaFile = path.join(dir, 'background.json');
  const frmMap = path.join(opts.config.MODS_DIR, ...FRM_MAP);
  await app.register(multipart, { limits: { fileSize: MAX_BYTES, files: 1, fields: 5 } });
  app.addHook('preHandler', app.requireAuth);

  const readMeta = async (): Promise<Meta | null> => {
    try {
      return JSON.parse(await readFile(metaFile, 'utf8')) as Meta;
    } catch {
      return null;
    }
  };
  const writeMeta = async (m: Meta) => {
    await mkdir(dir, { recursive: true });
    await writeFile(`${metaFile}.tmp`, JSON.stringify(m, null, 2));
    await rename(`${metaFile}.tmp`, metaFile);
  };
  const frmMapInfo = async () => {
    try {
      const s = await stat(frmMap);
      return s.isFile() ? s : null;
    } catch {
      return null;
    }
  };
  /** Source active : import de l'utilisateur, sinon carte du mod FRM, sinon rien. */
  const resolve = async () => {
    const meta = await readMeta();
    const frm = await frmMapInfo();
    if (meta?.file) {
      const p = path.join(dir, meta.file);
      try {
        const s = await stat(p);
        return { source: 'upload' as const, path: p, mime: meta.mime, bounds: meta.bounds ?? DEFAULT_BOUNDS, version: `${s.mtimeMs}`, meta, frmAvailable: Boolean(frm) };
      } catch {
        /* fichier disparu : on retombe sur la carte FRM */
      }
    }
    if (frm) return { source: 'frm' as const, path: frmMap, mime: 'image/avif', bounds: meta?.bounds ?? DEFAULT_BOUNDS, version: `${frm.mtimeMs}`, meta, frmAvailable: true };
    return { source: null, path: null, mime: null, bounds: meta?.bounds ?? DEFAULT_BOUNDS, version: null, meta, frmAvailable: false };
  };

  app.get('/meta', async () => {
    const r = await resolve();
    return {
      source: r.source,
      bounds: r.bounds,
      defaultBounds: DEFAULT_BOUNDS,
      calibrated: Boolean(r.meta?.bounds),
      url: r.source ? `/api/factory/map-background?v=${encodeURIComponent(r.version!)}` : null,
      frmAvailable: r.frmAvailable,
      uploaded: r.source === 'upload',
    };
  });

  app.get('/', async (_req, reply) => {
    const r = await resolve();
    if (!r.path) return reply.code(404).send(errorBody('no_map_background', 'Aucun fond de carte', 404, 'backend'));
    reply.header('Content-Type', r.mime);
    reply.header('Cache-Control', 'private, max-age=604800, immutable');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(createReadStream(r.path));
  });

  app.post('/', { preHandler: app.requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send(errorBody('bad_request', 'Aucun fichier reçu', 400, 'backend'));
    const buf = await file.toBuffer().catch(() => null);
    if (!buf || file.file.truncated) return reply.code(413).send(errorBody('too_large', 'Image trop lourde (30 Mo au plus)', 413, 'backend'));
    const kind = sniffImage(buf);
    if (!kind) return reply.code(415).send(errorBody('unsupported_image', 'Format non reconnu : PNG, JPEG, WebP ou AVIF', 415, 'backend'));
    await mkdir(dir, { recursive: true });
    const old = await readMeta();
    const name = `background.${kind.ext}`;
    await writeFile(path.join(dir, `${name}.tmp`), buf);
    await rename(path.join(dir, `${name}.tmp`), path.join(dir, name));
    if (old?.file && old.file !== name) await rm(path.join(dir, old.file), { force: true });
    await writeMeta({ file: name, mime: kind.mime, bounds: old?.bounds ?? null, updatedAt: new Date().toISOString() });
    app.journal.add({ kind: 'admin', level: 'info', title: 'Fond de carte importé', detail: `${kind.mime}, ${Math.round(buf.length / 1024)} Ko`, actor: req.user?.displayName });
    return { ok: true };
  });

  app.put('/bounds', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = boundsBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Bornes invalides', 400, 'backend'));
    const old = await readMeta();
    const bounds = 'reset' in parsed.data ? null : parsed.data;
    await writeMeta({ file: old?.file ?? '', mime: old?.mime ?? '', bounds, updatedAt: new Date().toISOString() });
    return { ok: true, bounds: bounds ?? DEFAULT_BOUNDS };
  });

  app.delete('/', { preHandler: app.requireAdmin }, async (req) => {
    const old = await readMeta();
    if (old?.file) await rm(path.join(dir, old.file), { force: true });
    await writeMeta({ file: '', mime: '', bounds: old?.bounds ?? null, updatedAt: new Date().toISOString() });
    app.journal.add({ kind: 'admin', level: 'info', title: 'Fond de carte importé supprimé', actor: req.user?.displayName });
    return { ok: true };
  });
}

/**
 * Icônes du jeu (ressources, limaces, somersloops…) servies depuis les fichiers du mod FRM installé
 * sur le serveur (www/map/classnamed/<Classe>.avif), en lecture seule : rien n'est copié dans le portail.
 */
export async function gameIconsRoutes(app: FastifyInstance, opts: { config: Config }) {
  const dir = path.join(opts.config.MODS_DIR, 'GameFeatures', 'FicsitRemoteMonitoring', 'www', 'map', 'classnamed');
  app.addHook('preHandler', app.requireAuth);
  const markers = path.join(opts.config.MODS_DIR, 'GameFeatures', 'FicsitRemoteMonitoring', 'www', 'map', 'normal', 'markers');
  const NAME = /^[A-Za-z0-9_]{1,80}$/;

  app.get('/', async () => {
    try {
      const names = (await readdir(dir)).filter((f) => f.endsWith('.avif')).map((f) => f.slice(0, -5)).filter((n) => NAME.test(n));
      return { available: true, icons: names.sort() };
    } catch {
      return { available: false, icons: [] };
    }
  });

  app.get<{ Params: { name: string } }>('/:name', async (req, reply) => {
    const name = req.params.name.replace(/\.avif$/, '');
    if (!NAME.test(name)) return reply.code(400).send(errorBody('bad_request', 'Nom d’icône invalide', 400, 'backend'));
    // Icônes des ressources (classnamed), sinon pictogrammes de la carte FRM (markers : drop_pod…).
    let file = '';
    for (const d of [dir, markers]) {
      const f = path.join(d, `${name}.avif`);
      if (await stat(f).then((st) => st.isFile(), () => false)) {
        file = f;
        break;
      }
    }
    if (!file) return reply.code(404).send(errorBody('icon_not_found', 'Icône introuvable', 404, 'backend'));
    reply.header('Content-Type', 'image/avif');
    reply.header('Cache-Control', 'private, max-age=604800');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(createReadStream(file));
  });
}
