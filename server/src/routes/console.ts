import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { errorBody } from '../errors.js';
import type { SatisfactoryClient } from '../sfapi/client.js';
import type { StatusTracker } from '../services/statusTracker.js';

const runBody = z.object({ command: z.string().trim().min(1).max(2000) });

/** Commandes qui arrêtent le serveur : on arme le mode « chargement » pour l'affichage. */
const SHUTDOWN_COMMANDS = new Set(['quit', 'stop', 'exit']);

export default async function consoleRoutes(app: FastifyInstance, opts: { client: SatisfactoryClient; tracker: StatusTracker }) {
  app.addHook('preHandler', app.requireAuth);
  app.addHook('preHandler', app.requireAdmin);

  app.post('/run', async (req, reply) => {
    const parsed = runBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Empty command', 400, 'backend'));
    const command = parsed.data.command;
    const result = await opts.client.runCommand(command);
    if (SHUTDOWN_COMMANDS.has(command.toLowerCase())) opts.tracker.markLoading();
    // The name only: some commands carry a password.
    req.log.info({ command: command.split(/\s/)[0], ok: result.returnValue }, 'Console command');
    return { command, output: result.commandResult, ok: result.returnValue, ranAt: new Date().toISOString() };
  });
}
