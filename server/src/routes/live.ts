import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { FrmService, FrmTopic } from '../services/frm.js';
import type { GameStarts } from '../services/gameStarts.js';

/**
 * Flux « en direct » (Server-Sent Events) : le backend reste seul à interroger FRM et
 * pousse ses instantanés aux navigateurs connectés, qui se mettent à jour sans recharger.
 *
 *   event: hello     → {boot, starts} : change quand le portail ou le jeu a démarré (l'écran relance la carte)
 *   event: overview  → vue d'ensemble de l'usine (énergie, machines, alertes, joueurs, état live)
 *   event: changed   → {topics:[...]} : données à relire si la vue concernée est ouverte
 *   event: journal   → nouvelle entrée du journal
 */
export default async function liveRoutes(app: FastifyInstance, opts: { frm: FrmService; gameStarts: GameStarts; heartbeatMs?: number; throttleMs?: number; playersMs?: number }) {
  const { frm, gameStarts } = opts;
  const boot = randomUUID();
  let clients = 0;
  const MAX_CLIENTS = 50;

  app.get('/', { preHandler: app.requireAuth }, async (req, reply) => {
    if (clients >= MAX_CLIENTS) return reply.code(503).send({ error: { code: 'too_many_streams', message: 'Too many open streams' } });
    clients++;
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = (event: string, data: unknown) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    res.write('retry: 5000\n\n');
    const hello = () => send('hello', { boot, starts: gameStarts.count });
    hello();
    const unsubStarts = gameStarts.subscribe(hello);
    send('overview', frm.overview());

    // Regroupe les relevés rapprochés (énergie + usine + joueurs) en un seul envoi.
    const pending = new Set<FrmTopic>();
    let timer: NodeJS.Timeout | null = null;
    const flush = () => {
      timer = null;
      send('overview', frm.overview());
      send('changed', { topics: [...pending] });
      pending.clear();
    };
    const unsubFrm = frm.subscribe((topic) => {
      pending.add(topic);
      timer ??= setTimeout(flush, opts.throttleMs ?? 400);
    });
    const unsubJournal = app.journal.subscribe((e) => send('journal', e));
    const hb = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), opts.heartbeatMs ?? 25_000);
    hb.unref?.();

    const close = () => {
      if (timer) clearTimeout(timer);
      clearInterval(hb);
      unsubFrm();
      unsubStarts();
      unsubJournal();
      clients = Math.max(0, clients - 1);
    };
    req.raw.on('close', close);
  });

  // ---------------------------------------------------------------- carte en direct
  // Positions des joueurs environ chaque seconde, uniquement tant qu'au moins une carte est ouverte
  // (et toutes les 5 s si personne n'est en ligne) : le thread de jeu n'est sollicité que si utile.
  const mapClients = new Set<(data: unknown) => void>();
  let tick: NodeJS.Timeout | null = null;
  let inflight = false;
  let lastOnline = 0;
  const fast = opts.playersMs ?? 1_000;
  const schedule = () => {
    if (tick || mapClients.size === 0) return;
    tick = setTimeout(run, lastOnline > 0 ? fast : Math.max(fast, 5_000));
    tick.unref?.();
  };
  const run = async () => {
    tick = null;
    if (mapClients.size === 0) return;
    if (!inflight) {
      inflight = true;
      try {
        const r = await frm.readPlayersLive();
        if (r) {
          lastOnline = r.data.filter((p) => p.online).length;
          const payload = { at: r.at, players: r.data.map((p) => ({ id: p.id, name: p.name, online: p.online, hp: p.hp, x: p.location?.x ?? null, y: p.location?.y ?? null, heading: p.heading })) };
          for (const send of mapClients) send(payload);
        }
      } finally {
        inflight = false;
      }
    }
    schedule();
  };

  app.get('/players', { preHandler: app.requireAuth }, async (req, reply) => {
    if (!frm.enabled) return reply.code(503).send({ error: { code: 'frm_disabled', message: 'FRM mod disabled' } });
    if (mapClients.size >= MAX_CLIENTS) return reply.code(503).send({ error: { code: 'too_many_streams', message: 'Too many open streams' } });
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    const send = (data: unknown) => {
      if (!res.writableEnded) res.write(`event: players\ndata: ${JSON.stringify(data)}\n\n`);
    };
    mapClients.add(send);
    void run();
    const hb = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), opts.heartbeatMs ?? 25_000);
    hb.unref?.();
    req.raw.on('close', () => {
      clearInterval(hb);
      mapClients.delete(send);
      if (mapClients.size === 0 && tick) {
        clearTimeout(tick);
        tick = null;
      }
    });
  });
}
