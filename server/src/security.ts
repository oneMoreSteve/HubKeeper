import type { FastifyInstance, FastifyRequest } from 'fastify';
import { errorBody } from './errors.js';

/** Everything HubKeeper shows comes from itself. Inline styles are needed by React; blob: and data: by image previews. */
const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

function hostOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
}

/**
 * A page of another site must not act with the visitor's session. SameSite cookies are not enough: for a browser,
 * every service of one machine (http://nas:8080 and http://nas:3080) belongs to the same site.
 * Requests without Origin nor Sec-Fetch-Site do not come from a web page (scripts, curl).
 */
export function comesFromElsewhere(req: Pick<FastifyRequest, 'headers'>, publicUrl?: string): boolean {
  const site = req.headers['sec-fetch-site'];
  if (site) return site !== 'same-origin' && site !== 'none';
  const { origin, host } = req.headers;
  if (origin === undefined) return false;
  // Another page cannot set X-Forwarded-Host without a CORS permission, which HubKeeper never gives.
  const forwarded = String(req.headers['x-forwarded-host'] ?? '').split(',').map((h) => h.trim());
  const from = hostOf(origin);
  return from === null || ![host, ...forwarded, hostOf(publicUrl)].includes(from);
}

export function protect(app: FastifyInstance, publicUrl?: string): void {
  app.addHook('onRequest', async (req, reply) => {
    reply.headers(SECURITY_HEADERS);
    // Live streams answer through the raw response, which ignores reply.headers().
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.raw.setHeader(k, v);
    if (!READ_ONLY.has(req.method) && comesFromElsewhere(req, publicUrl)) {
      req.log.warn({ origin: req.headers.origin }, 'Request from another site refused');
      return reply.code(403).send(errorBody('foreign_origin', 'Request refused: it comes from another site. Behind a reverse proxy, set PUBLIC_URL.', 403, 'backend'));
    }
  });
}
