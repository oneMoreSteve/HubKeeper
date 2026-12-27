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
  .refine((b) => b.days !== undefined || b.inactivity !== undefined, 'Rien à modifier');

export default async function settingsRoutes(app: FastifyInstance, opts: { client: SatisfactoryClient; idlePause?: IdlePauseService }) {
  const { client, idlePause } = opts;
  app.addHook('preHandler', app.requireAuth);

  app.get('/options', async () => {
    const r = await client.getServerOptions();
    return { options: buildOptionViews(r.serverOptions, r.pendingServerOptions), raw: r };
  });

  app.put('/options', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = optionsBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Options invalides', 400, 'backend'));
    const updated: Record<string, string> = {};
    try {
      for (const [k, v] of Object.entries(parsed.data.options)) updated[k] = normalizeOptionValue(k, v);
    } catch (err) {
      return reply.code(400).send(errorBody('bad_request', err instanceof Error ? err.message : 'Valeur invalide', 400, 'backend'));
    }
    if (Object.keys(updated).length === 0) return reply.code(400).send(errorBody('bad_request', 'Aucune option à appliquer', 400, 'backend'));
    await client.applyServerOptions(updated);
    req.log.info({ keys: Object.keys(updated) }, 'Options serveur appliquées');
    app.journal.add({ kind: 'admin', level: 'info', title: 'Options du serveur modifiées', detail: Object.entries(updated).map(([k, v]) => `${k} = ${v}`).join(', '), actor: req.user?.displayName });
    const r = await client.getServerOptions();
    return { options: buildOptionViews(r.serverOptions, r.pendingServerOptions), applied: updated };
  });

  app.post('/rename', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = renameBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Nom de serveur invalide (1 à 64 caractères)', 400, 'backend'));
    await client.renameServer(parsed.data.serverName);
    app.journal.add({ kind: 'admin', level: 'info', title: `Serveur renommé « ${parsed.data.serverName} »`, actor: req.user?.displayName });
    return { ok: true, serverName: parsed.data.serverName };
  });

  app.post('/client-password', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = clientPasswordBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Mot de passe invalide', 400, 'backend'));
    await client.setClientPassword(parsed.data.password);
    req.log.info({ removed: parsed.data.password === '' }, 'Mot de passe client modifié');
    app.journal.add({ kind: 'admin', level: 'info', title: parsed.data.password === '' ? 'Mot de passe des joueurs retiré' : 'Mot de passe des joueurs changé', actor: req.user?.displayName });
    return { ok: true, removed: parsed.data.password === '' };
  });

  app.get('/idle-pause', async (_req, reply) => {
    if (!idlePause) return reply.code(503).send(errorBody('idle_pause_disabled', 'Service indisponible', 503, 'backend'));
    return idlePause.status();
  });

  app.put('/idle-pause', { preHandler: app.requireAdmin }, async (req, reply) => {
    if (!idlePause) return reply.code(503).send(errorBody('idle_pause_disabled', 'Service indisponible', 503, 'backend'));
    const parsed = idlePauseBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(errorBody('bad_request', 'Réglage invalide', 400, 'backend'));
    let status = idlePause.status();
    if (parsed.data.days !== undefined) {
      status = await idlePause.setDays(parsed.data.days);
      req.log.info({ days: parsed.data.days }, 'Pause automatique différée reconfigurée');
      app.journal.add({ kind: 'pause', level: 'info', title: parsed.data.days > 0 ? `Pause automatique après ${parsed.data.days} jour(s) sans joueur` : 'Pause automatique différée désactivée', actor: req.user?.displayName });
    }
    if (parsed.data.inactivity) {
      status = await idlePause.setInactivity(parsed.data.inactivity);
      const c = status.inactivity;
      app.journal.add({
        kind: 'pause',
        level: 'info',
        title: c.enabled ? `Pause sur arrêt de l’usine activée (${c.minutes} min, seuil ${c.thresholdPct} %)` : 'Pause sur arrêt de l’usine désactivée',
        actor: req.user?.displayName,
      });
    }
    return status;
  });
}
