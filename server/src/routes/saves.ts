import multipart from '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { Readable } from 'node:stream';
import { z } from 'zod';
import type { Config } from '../config.js';
import { errorBody } from '../errors.js';
import type { SatisfactoryClient } from '../sfapi/client.js';
import type { StatusTracker } from '../services/statusTracker.js';

/** Nom de save : pas de séparateur de chemin ni de caractère de contrôle. */
export const saveNameSchema = z
  .string()
  .trim()
  .min(1, 'Empty save name')
  .max(120, 'Save name too long')
  .regex(/^[^\\/:*?"<>|]+$/, 'Forbidden characters in the save name')
  .refine((s) => !/\p{Cc}/u.test(s), 'Forbidden characters in the save name')
  .refine((s) => s !== '.' && s !== '..', 'Invalid save name');

const saveBody = z.object({ saveName: saveNameSchema });
const loadBody = z.object({ saveName: saveNameSchema, enableAdvancedGameSettings: z.boolean().optional().default(false) });

export function stripSavExtension(name: string): string {
  return name.replace(/\.sav$/i, '');
}

export default async function savesRoutes(
  app: FastifyInstance,
  opts: { config: Config; client: SatisfactoryClient; tracker: StatusTracker },
) {
  const { client, tracker, config } = opts;
  await app.register(multipart, {
    limits: { fileSize: Math.floor(config.MAX_UPLOAD_MB * 1024 * 1024), files: 1, fields: 10 },
  });
  app.addHook('preHandler', app.requireAuth);

  app.get('/sessions', async () => {
    const result = await client.enumerateSessions();
    const sessions = result.sessions.map((s) => ({
      ...s,
      saveHeaders: [...s.saveHeaders].sort((a, b) => b.saveDateTime.localeCompare(a.saveDateTime)),
    }));
    const current = result.currentSessionIndex >= 0 ? result.sessions[result.currentSessionIndex]?.sessionName ?? null : null;
    return { sessions, currentSessionName: current };
  });

  app.post('/save', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = saveBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', parsed.error.issues[0]?.message ?? 'Invalid request', 400, 'backend'));
    await client.saveGame(parsed.data.saveName);
    app.journal.add({ kind: 'save', level: 'info', title: `Save “${parsed.data.saveName}” created`, actor: req.user?.displayName });
    return { ok: true, saveName: parsed.data.saveName };
  });

  app.post('/load', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = loadBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', parsed.error.issues[0]?.message ?? 'Invalid request', 400, 'backend'));
    await client.loadGame(parsed.data.saveName, parsed.data.enableAdvancedGameSettings);
    tracker.markLoading(parsed.data.saveName);
    app.journal.add({ kind: 'save', level: 'warning', title: `Loading save “${parsed.data.saveName}”`, actor: req.user?.displayName });
    return { ok: true, loading: true };
  });

  app.get<{ Params: { saveName: string } }>('/download/:saveName', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = saveNameSchema.safeParse(stripSavExtension(req.params.saveName));
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', parsed.error.issues[0]?.message ?? 'Invalid name', 400, 'backend'));
    const file = await client.downloadSaveGame(parsed.data);
    const safeName = encodeURIComponent(`${parsed.data}.sav`);
    reply.header('Content-Type', file.contentType || 'application/octet-stream');
    reply.header('Content-Disposition', `attachment; filename="${parsed.data.replace(/["\\]/g, '_')}.sav"; filename*=UTF-8''${safeName}`);
    if (file.contentLength) reply.header('Content-Length', String(file.contentLength));
    return reply.send(Readable.fromWeb(file.body as never));
  });

  app.post('/upload', { preHandler: app.requireAdmin }, async (req, reply) => {
    const part = await req.file();
    if (!part) return reply.code(400).send(errorBody('bad_request', 'No file received', 400, 'backend'));
    const fieldValue = (name: string): string | undefined => {
      const f = part.fields[name];
      const first = Array.isArray(f) ? f[0] : f;
      return first && 'value' in first ? String(first.value) : undefined;
    };
    const rawName = fieldValue('saveName') ?? stripSavExtension(part.filename ?? '');
    const parsedName = saveNameSchema.safeParse(stripSavExtension(rawName));
    if (!parsedName.success) return reply.code(400).send(errorBody('bad_request', parsedName.error.issues[0]?.message ?? 'Invalid name', 400, 'backend'));
    const load = fieldValue('load') === 'true';
    const advanced = fieldValue('advanced') === 'true';

    const buffer = await part.toBuffer();
    if (buffer.length === 0) return reply.code(400).send(errorBody('bad_request', 'Empty file', 400, 'backend'));

    await client.uploadSaveGame({
      saveName: parsedName.data,
      file: buffer,
      fileName: `${parsedName.data}.sav`,
      loadSaveGame: load,
      enableAdvancedGameSettings: advanced,
    });
    if (load) tracker.markLoading(parsedName.data);
    app.journal.add({ kind: 'save', level: load ? 'warning' : 'info', title: `Save “${parsedName.data}” imported${load ? ' and loaded' : ''}`, actor: req.user?.displayName });
    return reply.code(201).send({ ok: true, saveName: parsedName.data, loading: load });
  });
}
