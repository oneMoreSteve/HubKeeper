import type { FastifyInstance } from 'fastify';
import { JOURNAL_KINDS, type JournalKind } from '../services/journal.js';

export default async function journalRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.requireAuth);
  app.get<{ Querystring: { limit?: string; kinds?: string; since?: string } }>('/', async (req) => {
    const limit = Math.min(2000, Math.max(1, Number(req.query.limit ?? 200) || 200));
    const kinds = (req.query.kinds ?? '').split(',').filter((k): k is JournalKind => (JOURNAL_KINDS as string[]).includes(k));
    const since = Number(req.query.since) || undefined;
    return { events: app.journal.list({ limit, kinds, since }) };
  });
}
