import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SESSION_COOKIE } from '../auth/plugin.js';
import { ROLES, type Role } from '../auth/users.js';
import type { Config } from '../config.js';
import { errorBody } from '../errors.js';

const loginBody = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(512), remember: z.boolean().optional() });
const policyBody = z.object({ rememberDays: z.number().int().min(0).max(365) });
const meBody = z.object({ displayName: z.string().max(80) });
const prefValue = z.union([z.boolean(), z.number().finite(), z.string().max(80), z.array(z.string().max(80)).max(30)]);
const prefsBody = z.record(z.string().regex(/^[a-zA-Z]{1,32}$/), prefValue.nullable());
const passwordBody = z.object({ currentPassword: z.string().min(1).max(512), newPassword: z.string().max(512) });
const roleSchema = z.enum(ROLES as unknown as [Role, ...Role[]]);
const createBody = z.object({ username: z.string().max(64), displayName: z.string().max(80).optional(), role: roleSchema, password: z.string().max(512) });
const updateBody = z.object({ displayName: z.string().max(80).optional(), role: roleSchema.optional(), password: z.string().max(512).optional(), playerName: z.string().trim().max(64).nullable().optional() });

const bad = (message = 'Requête invalide') => errorBody('bad_request', message, 400, 'backend');

export default async function authRoutes(app: FastifyInstance, opts: { config: Config }) {
  const { config } = opts;
  const users = app.users;
  await app.register(rateLimit, { global: false });

  app.post('/login', { config: { rateLimit: { max: config.LOGIN_MAX_PER_MINUTE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const parsed = loginBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad('Identifiant et mot de passe requis'));
    const user = await users.authenticate(parsed.data.username, parsed.data.password);
    if (!user) {
      req.log.warn({ ip: req.ip, username: parsed.data.username }, 'Échec de connexion');
      return reply.code(401).send(errorBody('invalid_credentials', 'Identifiant ou mot de passe incorrect', 401, 'backend'));
    }
    // « Rester connecté » : cookie et session durent le nombre de jours réglé par l'admin ;
    // sinon cookie de session du navigateur (oublié à sa fermeture).
    const days = app.portalSettings.get().rememberDays;
    const remember = Boolean(parsed.data.remember) && days > 0;
    const ttlMs = remember ? days * 86_400_000 : config.SESSION_TTL_HOURS * 3_600_000;
    const id = app.sessions.create(user.id, { ttlMs, persistent: remember });
    reply.setCookie(SESSION_COOKIE, id, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: config.COOKIE_SECURE,
      signed: true,
      ...(remember ? { maxAge: days * 86_400 } : {}),
    });
    req.log.info({ username: user.username, role: user.role, remember }, 'Connexion');
    return { authenticated: true, user: { ...user, prefs: users.prefs(user.id) } };
  });

  app.post('/logout', async (req, reply) => {
    app.sessions.destroy(app.sessionIdOf(req));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { authenticated: false, user: null };
  });

  /** Durée de « Rester connecté » (publique : affichée sur l'écran de connexion). */
  app.get('/policy', async () => app.portalSettings.get());

  app.put('/policy', { preHandler: app.requireAdmin }, async (req, reply) => {
    const parsed = policyBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad('Durée invalide (0 à 365 jours)'));
    const v = await app.portalSettings.set({ rememberDays: parsed.data.rememberDays });
    app.journal.add({ kind: 'admin', level: 'info', title: v.rememberDays ? `« Rester connecté » : ${v.rememberDays} jour(s)` : '« Rester connecté » désactivé', actor: req.user?.displayName });
    return v;
  });

  app.get('/me', async (req) => {
    const user = app.currentUser(req);
    return { authenticated: user !== null, user: user && { ...user, prefs: users.prefs(user.id) } };
  });

  // ------------------------------------------------------------ mon compte

  app.patch('/me', { preHandler: app.requireAuth }, async (req, reply) => {
    const parsed = meBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    const user = await users.update(req.user!.id, { displayName: parsed.data.displayName });
    return { authenticated: true, user: { ...user, prefs: users.prefs(user.id) } };
  });

  /** Mes préférences d'affichage : chacun ne modifie que les siennes, lecteurs compris. */
  app.patch('/prefs', { preHandler: app.requireAuth }, async (req, reply) => {
    const parsed = prefsBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad('Préférences invalides'));
    return { prefs: await users.patchPrefs(req.user!.id, parsed.data) };
  });

  app.post('/password', { preHandler: app.requireAuth }, async (req, reply) => {
    const parsed = passwordBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    if (!(await users.checkPassword(req.user!.id, parsed.data.currentPassword))) {
      return reply.code(400).send(errorBody('wrong_current_password', 'Mot de passe actuel incorrect', 400, 'backend'));
    }
    await users.update(req.user!.id, { password: parsed.data.newPassword });
    app.sessions.destroyUser(req.user!.id, app.sessionIdOf(req));
    return { ok: true };
  });

  // ------------------------------------------------------------ gestion des comptes (admin)

  const adminOnly = { preHandler: [app.requireAuth, app.requireAdmin] };

  app.get('/users', adminOnly, async () => ({ users: users.list() }));

  app.post('/users', adminOnly, async (req, reply) => {
    const parsed = createBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    const user = await users.create(parsed.data);
    req.log.info({ by: req.user!.username, username: user.username, role: user.role }, 'Compte créé');
    return reply.code(201).send({ user });
  });

  app.patch<{ Params: { id: string } }>('/users/:id', adminOnly, async (req, reply) => {
    const parsed = updateBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    const user = await users.update(req.params.id, parsed.data);
    if (parsed.data.password !== undefined) app.sessions.destroyUser(user.id, user.id === req.user!.id ? app.sessionIdOf(req) : undefined);
    req.log.info({ by: req.user!.username, username: user.username, fields: Object.keys(parsed.data) }, 'Compte modifié');
    return { user };
  });

  app.delete<{ Params: { id: string } }>('/users/:id', adminOnly, async (req, reply) => {
    if (req.params.id === req.user!.id) {
      return reply.code(400).send(errorBody('cannot_delete_self', 'Vous ne pouvez pas supprimer votre propre compte', 400, 'backend'));
    }
    await users.remove(req.params.id);
    app.sessions.destroyUser(req.params.id);
    return { ok: true };
  });
}
