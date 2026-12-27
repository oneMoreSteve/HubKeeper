import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import { listMods } from '../services/mods.js';

export default async function modsRoutes(app: FastifyInstance, opts: { config: Config }) {
  app.addHook('preHandler', app.requireAuth);
  app.get('/', async () => listMods(opts.config.MODS_DIR));
}
