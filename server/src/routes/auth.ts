import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { SESSION_COOKIE } from '../auth/plugin.js';
import type { InviteStore } from '../auth/invites.js';
import type { SetupCode } from '../auth/setup.js';
import { ROLES, type PublicUser, type Role } from '../auth/users.js';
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

const accountFields = { username: z.string().max(64), displayName: z.string().max(80).optional(), password: z.string().max(512) };
const setupBody = z.object({ code: z.string().min(1).max(32), ...accountFields });
const tokenField = z.string().min(20).max(64);
const checkBody = z.object({ token: tokenField });
const acceptBody = z.object({ token: tokenField, ...accountFields });
const inviteBody = z.object({ name: z.string().trim().min(1).max(40), playerName: z.string().trim().max(64).nullable().optional() });
/** New accounts are offered the short guide once. */
const NEW_ACCOUNT = { welcome: true };

const bad = (message = 'Invalid request') => errorBody('bad_request', message, 400, 'backend');

export default async function authRoutes(app: FastifyInstance, opts: { config: Config; setup: SetupCode; invites: InviteStore }) {
  const { config, setup, invites } = opts;
  const users = app.users;
  await app.register(rateLimit, { global: false });

  /** Ouvre la session d'un compte et renvoie ce que l'interface attend de /me. */
  const signIn = (reply: FastifyReply, user: PublicUser, wantsRemember: boolean) => {
    // « Rester connecté » : cookie et session durent le nombre de jours réglé par l'admin ;
    // sinon cookie de session du navigateur (oublié à sa fermeture).
    const days = app.portalSettings.get().rememberDays;
    const remember = wantsRemember && days > 0;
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
    return { authenticated: true, user: { ...user, prefs: users.prefs(user.id) } };
  };
  const limited = { config: { rateLimit: { max: config.LOGIN_MAX_PER_MINUTE, timeWindow: '1 minute' } } };

  app.post('/login', limited, async (req, reply) => {
    const parsed = loginBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad('Username and password required'));
    const user = await users.authenticate(parsed.data.username, parsed.data.password);
    if (!user) {
      req.log.warn({ ip: req.ip, username: parsed.data.username }, 'Sign-in failed');
      return reply.code(401).send(errorBody('invalid_credentials', 'Incorrect username or password', 401, 'backend'));
    }
    req.log.info({ username: user.username, role: user.role }, 'Sign-in');
    return signIn(reply, user, Boolean(parsed.data.remember));
  });

  // ------------------------------------------------------------ premier démarrage

  app.post('/setup/check', limited, async (req, reply) => {
    const code = z.object({ code: z.string().max(32) }).safeParse(req.body);
    if (code.success && setup.matches(code.data.code)) return { ok: true };
    return reply.code(403).send(errorBody('wrong_setup_code', 'This is not the right code', 403, 'backend'));
  });

  /** Crée le compte administrateur, une seule fois, avec le code affiché par l'installation. */
  let settingUp = false;
  app.post('/setup', limited, async (req, reply) => {
    if (!setup.active || settingUp) return reply.code(409).send(errorBody('setup_done', 'HubKeeper is already set up: sign in', 409, 'backend'));
    const parsed = setupBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    const { code, ...account } = parsed.data;
    if (!setup.matches(code)) {
      req.log.warn({ ip: req.ip }, 'Wrong first-start code');
      return reply.code(403).send(errorBody('wrong_setup_code', 'This is not the right code', 403, 'backend'));
    }
    settingUp = true;
    try {
      const user = await users.create({ ...account, displayName: account.displayName?.trim() || undefined, role: 'admin' });
      await users.patchPrefs(user.id, NEW_ACCOUNT);
      await setup.close();
      req.log.info({ username: user.username }, 'Administrator account created');
      return signIn(reply, user, true);
    } finally {
      settingUp = false;
    }
  });

  // ------------------------------------------------------------ invitations

  app.post('/invites/check', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const parsed = checkBody.safeParse(req.body);
    const invite = parsed.success ? invites.find(parsed.data.token) : null;
    if (!invite) return reply.code(404).send(errorBody('invite_invalid', 'This invitation is no longer valid. Ask for a new one.', 404, 'backend'));
    return { name: invite.name };
  });

  app.post('/invites/accept', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const parsed = acceptBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    const { token, ...account } = parsed.data;
    const user = await invites.use(token, async (invite) => {
      const u = await users.create({ ...account, displayName: account.displayName?.trim() || invite.name, role: 'viewer' });
      await users.patchPrefs(u.id, NEW_ACCOUNT);
      return invite.playerName ? users.update(u.id, { playerName: invite.playerName }) : u;
    });
    app.journal.add({ kind: 'admin', level: 'info', title: `${user.displayName} accepted the invitation`, actor: user.displayName });
    req.log.info({ username: user.username }, 'Invitation accepted');
    return signIn(reply, user, true);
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
    if (!parsed.success) return reply.code(400).send(bad('Invalid duration (0 to 365 days)'));
    const v = await app.portalSettings.set({ rememberDays: parsed.data.rememberDays });
    app.journal.add({ kind: 'admin', level: 'info', title: v.rememberDays ? `“Stay signed in”: ${v.rememberDays} day(s)` : '“Stay signed in” disabled', actor: req.user?.displayName });
    return v;
  });

  app.get('/me', async (req) => {
    const user = app.currentUser(req);
    return { authenticated: user !== null, user: user && { ...user, prefs: users.prefs(user.id) }, ...(setup.active ? { setup: true } : {}) };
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
    if (!parsed.success) return reply.code(400).send(bad('Invalid preferences'));
    return { prefs: await users.patchPrefs(req.user!.id, parsed.data) };
  });

  app.post('/password', { ...limited, preHandler: app.requireAuth }, async (req, reply) => {
    const parsed = passwordBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    if (!(await users.checkPassword(req.user!.id, parsed.data.currentPassword))) {
      return reply.code(400).send(errorBody('wrong_current_password', 'Current password incorrect', 400, 'backend'));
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
    await users.patchPrefs(user.id, NEW_ACCOUNT);
    req.log.info({ by: req.user!.username, username: user.username, role: user.role }, 'Account created');
    return reply.code(201).send({ user });
  });

  app.get('/invites', adminOnly, async () => ({ invites: invites.list() }));

  /** Le lien n'est renvoyé qu'ici, une seule fois. */
  app.post('/invites', adminOnly, async (req, reply) => {
    const parsed = inviteBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad('Give the name of the person to invite'));
    const made = await invites.create(parsed.data.name, parsed.data.playerName || null);
    req.log.info({ by: req.user!.username }, 'Invitation created');
    return reply.code(201).send({ ...made, baseUrl: config.PUBLIC_URL ?? null });
  });

  app.delete<{ Params: { id: string } }>('/invites/:id', adminOnly, async (req, reply) => {
    if (!(await invites.cancel(req.params.id))) return reply.code(404).send(errorBody('invite_not_found', 'Invitation not found', 404, 'backend'));
    return { ok: true };
  });

  app.patch<{ Params: { id: string } }>('/users/:id', adminOnly, async (req, reply) => {
    const parsed = updateBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(bad());
    const user = await users.update(req.params.id, parsed.data);
    if (parsed.data.password !== undefined) app.sessions.destroyUser(user.id, user.id === req.user!.id ? app.sessionIdOf(req) : undefined);
    req.log.info({ by: req.user!.username, username: user.username, fields: Object.keys(parsed.data) }, 'Account updated');
    return { user };
  });

  app.delete<{ Params: { id: string } }>('/users/:id', adminOnly, async (req, reply) => {
    if (req.params.id === req.user!.id) {
      return reply.code(400).send(errorBody('cannot_delete_self', 'You cannot delete your own account', 400, 'backend'));
    }
    await users.remove(req.params.id);
    app.sessions.destroyUser(req.params.id);
    return { ok: true };
  });
}
