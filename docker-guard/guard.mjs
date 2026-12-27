#!/usr/bin/env node
/**
 * Garde du socket Docker en LISTE BLANCHE stricte (remplace docker-socket-proxy).
 *
 * Seul conteneur à monter /var/run/docker.sock. N'autorise que, pour UN conteneur fixé par
 * configuration (GUARD_CONTAINER, jamais par la requête) :
 *   GET  /containers/<nom>/json
 *   GET  /containers/<nom>/logs?stdout&stderr&follow&tail&timestamps&since&until
 *   POST /containers/<nom>/restart?t=<0..GUARD_MAX_RESTART_T>   (sans corps)
 * avec un préfixe de version d'API facultatif (/v1.45/…). Tout le reste : 403.
 * La requête transmise au daemon est reconstruite à partir des éléments validés, jamais copiée.
 */
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const LOG_KEYS = new Set(['stdout', 'stderr', 'follow', 'tail', 'timestamps', 'since', 'until']);
const SAFE_VALUE = /^[0-9A-Za-z]{0,20}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

/**
 * Décide si une requête est autorisée.
 * @returns {{ ok: true, method: string, path: string } | { ok: false, reason: string }}
 */
export function decide(method, rawUrl, headers, opts) {
  const { container, maxRestartT = 120 } = opts;
  if (!NAME.test(container)) return { ok: false, reason: 'conteneur mal configuré' };
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/')) return { ok: false, reason: 'chemin invalide' };
  // Pas d'encodage, de remontée ni de double barre : on compare des segments bruts.
  if (/%|\.\.|\/\/|\\/.test(rawUrl)) return { ok: false, reason: 'chemin suspect' };
  const hasBody = (headers['content-length'] && headers['content-length'] !== '0') || headers['transfer-encoding'];
  if (hasBody) return { ok: false, reason: 'corps de requête interdit' };
  const url = new URL(rawUrl, 'http://guard');
  const segs = url.pathname.split('/').slice(1);
  if (segs[0] && /^v1\.\d{1,3}$/.test(segs[0])) segs.shift();
  if (segs.length !== 3 || segs[0] !== 'containers' || segs[1] !== container) return { ok: false, reason: 'route non autorisée' };
  const action = segs[2];
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length) return { ok: false, reason: 'paramètre répété' };

  if (method === 'GET' && action === 'json') {
    if (keys.length) return { ok: false, reason: 'paramètres interdits' };
    return { ok: true, method, path: `/containers/${container}/json` };
  }
  if (method === 'GET' && action === 'logs') {
    const q = new URLSearchParams();
    for (const [k, v] of url.searchParams) {
      if (!LOG_KEYS.has(k) || !SAFE_VALUE.test(v)) return { ok: false, reason: `paramètre de logs refusé : ${k}` };
      q.set(k, v);
    }
    return { ok: true, method, path: `/containers/${container}/logs${q.size ? `?${q}` : ''}` };
  }
  if (method === 'POST' && action === 'restart') {
    if (keys.some((k) => k !== 't')) return { ok: false, reason: 'paramètres interdits' };
    const t = url.searchParams.get('t');
    if (t !== null && !(/^\d{1,3}$/.test(t) && Number(t) <= maxRestartT)) return { ok: false, reason: 'délai de redémarrage hors bornes' };
    return { ok: true, method, path: `/containers/${container}/restart${t !== null ? `?t=${t}` : ''}` };
  }
  return { ok: false, reason: 'route non autorisée' };
}

export function createGuard({ container, socketPath = '/var/run/docker.sock', maxRestartT = 120, log = console }) {
  return http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
      return;
    }
    const d = decide(req.method ?? '', req.url ?? '', req.headers, { container, maxRestartT });
    if (!d.ok) {
      log.warn(`[guard] 403 ${req.method} ${String(req.url).slice(0, 200)} — ${d.reason}`);
      res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: `Interdit par la liste blanche : ${d.reason}` }));
      req.resume();
      return;
    }
    const up = http.request({ socketPath, method: d.method, path: d.path, headers: { Host: 'docker' } }, (r) => {
      const headers = {};
      for (const h of ['content-type', 'docker-experimental', 'api-version', 'ostype', 'server']) if (r.headers[h]) headers[h] = r.headers[h];
      res.writeHead(r.statusCode ?? 502, headers);
      r.pipe(res);
    });
    up.on('error', (err) => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: `Daemon Docker injoignable : ${err.message}` }));
    });
    // Le client coupe (fin d'un suivi de logs) : on coupe aussi vers le daemon.
    res.on('close', () => up.destroy());
    up.end();
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const container = process.env.GUARD_CONTAINER ?? '';
  const port = Number(process.env.GUARD_PORT ?? 2375);
  const maxRestartT = Number(process.env.GUARD_MAX_RESTART_T ?? 120);
  if (!NAME.test(container)) {
    console.error('GUARD_CONTAINER manquant ou invalide');
    process.exit(1);
  }
  createGuard({ container, socketPath: process.env.GUARD_SOCKET ?? '/var/run/docker.sock', maxRestartT }).listen(port, '0.0.0.0', () => {
    console.log(`[guard] liste blanche pour « ${container} » sur le port ${port}`);
  });
  process.on('SIGTERM', () => process.exit(0));
}
