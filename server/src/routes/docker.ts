import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { errorBody } from '../errors.js';
import { DockerClient, DockerError } from '../services/docker.js';
import type { StatusTracker } from '../services/statusTracker.js';

const logsQuery = z.object({ tail: z.coerce.number().int().min(1).max(5000).default(200) });

export function dockerErrorBody(err: DockerError) {
  return errorBody(err.code, err.message, err.httpStatus, 'docker');
}

export default async function dockerRoutes(app: FastifyInstance, opts: { docker: DockerClient; tracker: StatusTracker }) {
  const { docker, tracker } = opts;
  app.addHook('preHandler', app.requireAuth);

  app.get('/state', async (req, reply) => {
    if (!docker.enabled) return { enabled: false, container: docker.containerName, state: null };
    try {
      return { enabled: true, container: docker.containerName, state: await docker.inspect() };
    } catch (err) {
      if (err instanceof DockerError) return reply.code(err.httpStatus).send(dockerErrorBody(err));
      throw err;
    }
  });

  /** Server-Sent Events : une ligne de log par événement, suivi en direct. */
  app.get('/logs', { preHandler: app.requireAdmin }, async (req, reply) => {
    const q = logsQuery.safeParse(req.query);
    const tail = q.success ? q.data.tail : 200;
    if (!docker.enabled) return reply.code(503).send(errorBody('docker_disabled', 'Accès Docker non configuré', 503, 'docker'));

    const abort = new AbortController();
    req.raw.on('close', () => abort.abort());

    let iterator: AsyncGenerator<{ stream: string; text: string }>;
    try {
      iterator = docker.logs({ tail, follow: true, signal: abort.signal });
      // Force la première requête (inspect + ouverture du flux) pour renvoyer une erreur HTTP propre.
      const first = await iterator.next();
      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      reply.raw.write(`retry: 3000\n\n`);
      const send = (line: { stream: string; text: string }) =>
        reply.raw.write(`event: log\ndata: ${JSON.stringify(line)}\n\n`);
      if (!first.done) send(first.value);
      const heartbeat = setInterval(() => reply.raw.write(`: ping\n\n`), 15_000);
      try {
        for await (const line of iterator) {
          if (abort.signal.aborted) break;
          send(line);
        }
        reply.raw.write(`event: end\ndata: {}\n\n`);
      } catch (err) {
        if (!abort.signal.aborted) {
          reply.raw.write(`event: error\ndata: ${JSON.stringify({ message: err instanceof Error ? err.message : String(err) })}\n\n`);
        }
      } finally {
        clearInterval(heartbeat);
        reply.raw.end();
      }
      return;
    } catch (err) {
      if (err instanceof DockerError) return reply.code(err.httpStatus).send(dockerErrorBody(err));
      throw err;
    }
  });

  app.post('/restart', { preHandler: app.requireAdmin }, async (req, reply) => {
    try {
      await docker.restart(10);
    } catch (err) {
      if (err instanceof DockerError) return reply.code(err.httpStatus).send(dockerErrorBody(err));
      throw err;
    }
    tracker.markLoading();
    req.log.warn('Redémarrage du conteneur du serveur de jeu demandé');
    app.journal.add({ kind: 'admin', level: 'warning', title: 'Redémarrage du conteneur du jeu', actor: req.user?.displayName });
    return { ok: true };
  });
}
