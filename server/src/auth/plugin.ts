import fastifyCookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { Config } from '../config.js';
import { errorBody } from '../errors.js';
import { SessionStore } from './session.js';
import { PortalSettingsStore } from './portalSettings.js';
import path from 'node:path';
import { keptSecret } from './secret.js';
import type { PublicUser, UserStore } from './users.js';

export const SESSION_COOKIE = 'sfadmin_session';

type Guard = (req: FastifyRequest, reply: FastifyReply) => Promise<FastifyReply | void>;

declare module 'fastify' {
  interface FastifyInstance {
    sessions: SessionStore;
    portalSettings: PortalSettingsStore;
    users: UserStore;
    /** Connecté, quel que soit le rôle. Renseigne `req.user`. */
    requireAuth: Guard;
    /** À placer après requireAuth : réservé aux administrateurs. */
    requireAdmin: Guard;
    sessionIdOf: (req: FastifyRequest) => string | undefined;
    currentUser: (req: FastifyRequest) => PublicUser | null;
    journal: import('../services/journal.js').JournalService;
  }
  interface FastifyRequest {
    user: PublicUser | null;
  }
}

export default fp(async function authPlugin(app: FastifyInstance, opts: { config: Config; users: UserStore }) {
  const { config, users } = opts;
  await app.register(fastifyCookie, { secret: config.SESSION_SECRET ?? (await keptSecret(config.stateDir)), hook: 'onRequest' });

  const sessions = new SessionStore({ ttlMs: config.SESSION_TTL_HOURS * 3_600_000, file: path.join(config.stateDir, 'sessions.json') });
  await sessions.load();
  app.decorate('sessions', sessions);
  const portal = new PortalSettingsStore(path.join(config.stateDir, 'portal.json'));
  await portal.load();
  app.decorate('portalSettings', portal);
  app.addHook('onClose', async () => sessions.flush());
  app.decorate('users', users);
  app.decorateRequest('user', null);

  app.decorate('sessionIdOf', (req: FastifyRequest): string | undefined => {
    const raw = req.cookies[SESSION_COOKIE];
    if (!raw) return undefined;
    const unsigned = req.unsignCookie(raw);
    return unsigned.valid && unsigned.value ? unsigned.value : undefined;
  });

  app.decorate('currentUser', (req: FastifyRequest): PublicUser | null => {
    const uid = sessions.userIdOf(app.sessionIdOf(req));
    return uid ? users.get(uid) : null;
  });

  app.decorate('requireAuth', async (req: FastifyRequest, reply: FastifyReply) => {
    const user = app.currentUser(req);
    if (!user) {
      reply.code(401).send(errorBody('unauthenticated', 'Sign-in required', 401, 'backend'));
      return reply;
    }
    req.user = user;
  });

  app.decorate('requireAdmin', async (req: FastifyRequest, reply: FastifyReply) => {
    const user = req.user ?? app.currentUser(req);
    if (!user) {
      reply.code(401).send(errorBody('unauthenticated', 'Sign-in required', 401, 'backend'));
      return reply;
    }
    req.user = user;
    if (user.role !== 'admin') {
      reply.code(403).send(errorBody('forbidden_role', 'Administrators only', 403, 'backend'));
      return reply;
    }
  });
});
