import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { errorBody } from '../errors.js';
import type { FrmService } from '../services/frm.js';
import { NOTE_KINDS, type NotesStore } from '../services/notes.js';

const coord = z.number().finite().min(-1_000_000).max(1_000_000);
const createBody = z.object({
  kind: z.enum(NOTE_KINDS as [string, ...string[]]),
  text: z.string().trim().min(1).max(120),
  x: coord,
  y: coord,
  z: coord.nullable().optional(),
});
const idParam = z.string().uuid();

/** Repères partagés sur la carte : lecture et ajout pour tout compte, suppression par l'auteur ou un admin. */
export default async function notesRoutes(app: FastifyInstance, opts: { notes: NotesStore; frm: FrmService }) {
  const { notes, frm } = opts;
  app.addHook('preHandler', app.requireAuth);

  app.get('/', async () => ({ notes: notes.list() }));

  app.post('/', async (req, reply) => {
    const body = createBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send(errorBody('bad_request', 'Note invalide', 400, 'backend'));
    const u = req.user!;
    const note = notes.add({ kind: body.data.kind as never, text: body.data.text, x: Math.round(body.data.x), y: Math.round(body.data.y), z: body.data.z == null ? null : Math.round(body.data.z), author: u.username, authorName: u.displayName || u.username });
    req.log.info({ id: note.id, kind: note.kind }, 'Repère ajouté sur la carte');
    return { ok: true, note };
  });

  app.delete<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const id = idParam.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send(errorBody('bad_request', 'Requête invalide', 400, 'backend'));
    const note = notes.get(id.data);
    if (!note) return reply.code(404).send(errorBody('not_found', 'Repère introuvable', 404, 'backend'));
    const u = req.user!;
    if (note.author !== u.username && u.role !== 'admin') return reply.code(403).send(errorBody('forbidden', 'Seul son auteur ou un admin peut supprimer ce repère', 403, 'backend'));
    notes.remove(id.data);
    return { ok: true };
  });

  /** Fait apparaître le repère en jeu (ping mondial FRM, créé au nom du premier joueur connecté). */
  app.post<{ Params: { id: string } }>('/:id/ping', async (req, reply) => {
    if (!frm.enabled) return reply.code(503).send(errorBody('frm_disabled', 'Intégration Ficsit Remote Monitoring désactivée (FRM_ENABLED)', 503, 'backend'));
    const id = idParam.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send(errorBody('bad_request', 'Requête invalide', 400, 'backend'));
    const note = notes.get(id.data);
    if (!note) return reply.code(404).send(errorBody('not_found', 'Repère introuvable', 404, 'backend'));
    const online = (frm.latestPlayers()?.data ?? []).filter((p) => p.online && p.location);
    if (!online.length) return reply.code(409).send(errorBody('no_player', 'Aucun joueur en ligne : le ping en jeu a besoin d’un joueur connecté', 409, 'backend'));
    // Altitude : celle de la note si connue, sinon celle du joueur le plus proche (un ping a besoin d'un z).
    const nearest = online.reduce((a, b) => (Math.hypot(a.location!.x - note.x, a.location!.y - note.y) <= Math.hypot(b.location!.x - note.x, b.location!.y - note.y) ? a : b));
    const z = note.z ?? nearest.location!.z;
    const result = await frm.createPing(note.x, note.y, z);
    req.log.info({ id: note.id }, 'Ping en jeu créé via FRM');
    return { ok: true, result };
  });
}
