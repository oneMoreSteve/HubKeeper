import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import { errorBody } from '../errors.js';
import { listBackups, openBackup } from '../services/backups.js';

export default async function backupsRoutes(app: FastifyInstance, opts: { config: Config }) {
  const dir = opts.config.BACKUPS_DIR;
  app.addHook('preHandler', app.requireAuth);

  app.get('/', async () => listBackups(dir));

  app.get<{ Params: { name: string } }>('/:name/download', { preHandler: app.requireAdmin }, async (req, reply) => {
    const file = await openBackup(dir, req.params.name);
    if (!file) return reply.code(404).send(errorBody('not_found', 'Backup introuvable', 404, 'backend'));
    reply.header('Content-Type', file.contentType);
    reply.header('Content-Disposition', `attachment; filename="${file.fileName.replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    if (file.size !== null) reply.header('Content-Length', String(file.size));
    return reply.send(file.stream);
  });
}
