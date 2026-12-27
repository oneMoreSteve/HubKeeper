import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { errorBody } from '../errors.js';
import type { SatisfactoryClient } from '../sfapi/client.js';
import type { IdlePauseService } from '../services/idlePause.js';
import { buildOptionViews, normalizeOptionValue } from '../services/serverOptions.js';

const optionsBody = z.object({
  options: z.record(z.string().min(1).max(128), z.union([z.string().max(256), z.number(), z.boolean()])),
});
const renameBody = z.object({ serverName: z.string().trim().min(1).max(64) });
const clientPasswordBody = z.object({ password: z.string().max(128) });
const idlePauseBody = z
  .object({
    days: z.number().min(0).max(365).optional(),
    inactivity: z.object({ enabled: z.boolean().optional(), minutes: z.number().min(1).max(240).optional(), thresholdPct: z.number().min(0).max(100).optional() }).optional(),
  })
  .refine((b) => b.days !== undefined || b.inactivity !== undefined, 'Nothing to change');

export default async function settingsRoutes(app: FastifyInstance, opts: { client: SatisfactoryClient; idlePause?: IdlePauseService }) {
  const { client, idlePause } = opts;
  app.addHook('preHandler', app.requireAuth);

  app.get('/options', async () => {
    const r = await client.getServerOptions();
    return { options: buildOptionViews(r.serverOptions, r.pendingServerOptions), raw: r };
  });

  app.put('/options', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = optionsBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Invalid options', 400, 'backend'));
    const updated: Record<string, string> = {};
    try {
      for (const [k, v] of Object.entries(parsed.data.options)) updated[k] = normalizeOptionValue(k, v);
    } catch (err) {
      return reply.code(400).send(errorBody('bad_request', err instanceof Error ? err.message : 'Invalid value', 400, 'backend'));
    }
    if (Object.keys(updated).length === 0) return reply.code(400).send(errorBody('bad_request', 'No option to apply', 400, 'backend'));
    await client.applyServerOptions(updated);
    req.log.info({ keys: Object.keys(updated) }, 'Server options applied');
    app.journal.add({ kind: 'admin', level: 'info', title: 'Server options changed', detail: Object.entries(updated).map(([k, v]) => `${k} = ${v}`).join(', '), actor: req.user?.displayName });
    const r = await client.getServerOptions();
    return { options: buildOptionViews(r.serverOptions, r.pendingServerOptions), applied: updated };
  });

  app.post('/rename', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = renameBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Invalid server name (1 to 64 characters)', 400, 'backend'));
    await client.renameServer(parsed.data.serverName);
    app.journal.add({ kind: 'admin', level: 'info', title: `Server renamed “${parsed.data.serverName}”`, actor: req.user?.displayName });
    return { ok: true, serverName: parsed.data.serverName };
  });

  app.post('/client-password', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = clientPasswordBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Invalid password', 400, 'backend'));
    await client.setClientPassword(parsed.data.password);
    req.log.info({ removed: parsed.data.password === '' }, 'Client password changed');
    app.journal.add({ kind: 'admin', level: 'info', title: parsed.data.password === '' ? 'Player password removed' : 'Player password changed', actor: req.user?.displayName });
    return { ok: true, removed: parsed.data.password === '' };
  });

  app.get('/idle-pause', async (_req, reply) => {
    if (!idlePause) return reply.code(503).send(errorBody('idle_pause_disabled', 'Service unavailable', 503, 'backend'));
    return idlePause.status();
  });

  app.put('/idle-pause', { preHandler: app.requireAdmin }, async (req, reply) => {
    if (!idlePause) return reply.code(503).send(errorBody('idle_pause_disabled', 'Service unavailable', 503, 'backend'));
    const parsed = idlePauseBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Invalid setting', 400, 'backend'));
    let status = idlePause.status();
    if (parsed.data.days !== undefined) {
      status = await idlePause.setDays(parsed.data.days);
      req.log.info({ days: parsed.data.days }, 'Delayed auto pause reconfigured');
      app.journal.add({ kind: 'pause', level: 'info', title: parsed.data.days > 0 ? `Auto pause after ${parsed.data.days} day(s) without players` : 'Delayed auto pause disabled', actor: req.user?.displayName });
    }
    if (parsed.data.inactivity) {
      status = await idlePause.setInactivity(parsed.data.inactivity);
      const c = status.inactivity;
      app.journal.add({
        kind: 'pause',
        level: 'info',
        title: c.enabled ? `Pause on factory stop enabled (${c.minutes} min, threshold ${c.thresholdPct} %)` : 'Pause on factory stop disabled',
        actor: req.user?.displayName,
      });
    }
    return status;
  });
}
