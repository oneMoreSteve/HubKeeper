import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import path from 'node:path';
import authPlugin from './auth/plugin.js';
import { InviteStore } from './auth/invites.js';
import { SetupCode } from './auth/setup.js';
import { UserStore } from './auth/users.js';
import type { Config } from './config.js';
import { errorBody, errorHandler } from './errors.js';
import { protect } from './security.js';
import authRoutes from './routes/auth.js';
import backupsRoutes from './routes/backups.js';
import consoleRoutes from './routes/console.js';
import dockerRoutes from './routes/docker.js';
import factoryRoutes, { refreshCollectibles } from './routes/factory.js';
import modsRoutes from './routes/mods.js';
import savesRoutes from './routes/saves.js';
import settingsRoutes from './routes/settings.js';
import statusRoutes from './routes/status.js';
import { SatisfactoryClient } from './sfapi/client.js';
import { createGameDispatcher } from './sfapi/tls.js';
import { DockerClient } from './services/docker.js';
import { IdlePauseService } from './services/idlePause.js';
import { FrmService } from './services/frm.js';
import { CollectiblesStore } from './services/collectibles.js';
import { NotesStore } from './services/notes.js';
import { FactoryNamesStore } from './services/factoryNames.js';
import notesRoutes from './routes/notes.js';
import { GameStarts } from './services/gameStarts.js';
import { HistoryService } from './services/history.js';
import { JournalService } from './services/journal.js';
import journalRoutes from './routes/journal.js';
import liveRoutes from './routes/live.js';
import mapBackgroundRoutes, { gameIconsRoutes } from './routes/mapBackground.js';
import { chatSchema, schematicSchema } from './frm/schemas.js';
import { Notifier } from './services/notifier.js';
import { FrmHttpClient } from './frm/httpClient.js';
import { StatusTracker } from './services/statusTracker.js';

export interface AppDeps {
  client?: SatisfactoryClient;
  docker?: DockerClient;
  users?: UserStore;
  idlePause?: IdlePauseService;
  frm?: FrmService;
  collectibles?: CollectiblesStore;
  notes?: NotesStore;
  history?: HistoryService;
  journal?: JournalService;
  tracker?: StatusTracker;
  logger?: boolean | object;
}

export async function buildApp(config: Config, deps: AppDeps = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.logger ?? { level: config.LOG_LEVEL, redact: ['req.headers.authorization', 'req.headers.cookie'] },
    bodyLimit: 1024 * 1024,
    trustProxy: false,
    // Les écrans ouverts gardent un flux en direct sans fin : sans ceci, l'arrêt attendrait qu'ils partent.
    forceCloseConnections: true,
  });
  protect(app, config.PUBLIC_URL);

  const client =
    deps.client ??
    new SatisfactoryClient({
      host: config.SF_HOST,
      port: config.SF_PORT,
      token: config.SF_API_TOKEN,
      timeoutMs: config.SF_TIMEOUT_MS,
      dispatcher: createGameDispatcher({ fingerprintSha256: config.SF_CERT_FINGERPRINT_SHA256 }),
    });
  const tracker = deps.tracker ?? new StatusTracker(config.LOADING_GRACE_MS);
  const notifier = new Notifier({ webhookUrl: config.NOTIFY_WEBHOOK_URL, format: config.NOTIFY_FORMAT, lang: config.NOTIFY_LANG, log: app.log });
  const journal = deps.journal ?? new JournalService({ file: path.join(config.stateDir, 'journal.json') });
  await journal.load();
  app.decorate('journal', journal);
  app.addHook('onClose', async () => journal.flush());

  const idlePause =
    deps.idlePause ??
    new IdlePauseService({
      client,
      stateFile: path.join(config.stateDir, 'idle-pause.json'),
      defaultDays: config.IDLE_PAUSE_DAYS,
      pollMs: config.IDLE_PAUSE_POLL_MS,
      log: app.log,
      // Activité de l'usine pour la pause « début de partie » (machines configurées / en production, via FRM).
      activity: () => {
        const m = frm.latestMachines();
        if (!frm.enabled || !m) return null;
        const configured = m.data.filter((x) => x.isConfigured);
        return { producing: configured.filter((x) => x.isProducing).length, configured: configured.length, at: m.at };
      },
      onEvent: (kind, detail, reason) => {
        const at = new Date().toISOString();
        if (kind === 'paused') {
          const title = reason === 'inactivity' ? 'Game paused: factory stopped with no player' : 'Delayed auto pause triggered';
          journal.add({ kind: 'pause', level: 'warning', title, detail });
          void notifier.send({ title, message: detail, level: 'warning', at, key: `pause:${reason}` });
        } else if (kind === 'released') {
          journal.add({ kind: 'pause', level: 'info', title: 'Auto pause lifted', detail });
        } else if (kind === 'inactivity_alert') {
          journal.add({ kind: 'alert', level: 'warning', title: 'The factory has stopped', detail });
          void notifier.send({ title: 'The factory has stopped', message: detail, level: 'warning', at, key: 'inactivity' });
        } else {
          journal.add({ kind: 'alert', level: 'success', title: 'Resolved: production is running again', detail });
        }
      },
    });
  await idlePause.load();
  app.addHook('onReady', async () => idlePause.startIfEnabled());
  app.addHook('onClose', async () => idlePause.stop());

  const frm =
    deps.frm ??
    new FrmService({
      client: config.FRM_URL ? new FrmHttpClient(config.FRM_URL) : client,
      enabled: config.FRM_ENABLED,
      token: config.FRM_TOKEN,
      powerPollMs: config.FRM_POLL_POWER_S * 1000,
      factoryPollMs: config.FRM_POLL_FACTORY_S * 1000,
      playersPollMs: config.FRM_POLL_PLAYERS_S * 1000,
      livePowerPollMs: config.FRM_LIVE_POWER_S * 1000,
      liveFactoryPollMs: config.FRM_LIVE_FACTORY_S * 1000,
      livePlayersPollMs: config.FRM_LIVE_PLAYERS_S * 1000,
      notifier,
      log: app.log,
      onPlayers: (players) => journal.observePlayers(players),
      onAlert: (t) => journal.observeAlert(t),
      onAlertsSnapshot: (current) => journal.reconcileAlerts(current),
    });
  app.addHook('onReady', async () => frm.start());
  app.addHook('onClose', async () => frm.stop());

  const docker = deps.docker ?? new DockerClient({ baseUrl: config.DOCKER_PROXY_URL, containerName: config.DOCKER_CONTAINER_NAME });
  const gameStarts = new GameStarts({ startedAt: async () => (await docker.inspect()).startedAt, isLoading: () => tracker.isLoading() });

  const history =
    deps.history ??
    new HistoryService({
      client,
      frm,
      file: path.join(config.stateDir, 'history.json'),
      sampleMs: config.HISTORY_SAMPLE_S * 1000,
      log: app.log,
      onGameState: (state, at) => {
        journal.observeGameState(state, at);
        void gameStarts.observe(state !== null);
      },
    });
  await history.load();
  if (config.HISTORY_SAMPLE_S > 0) app.addHook('onReady', async () => history.start());

  // Journal : chat et paliers lus périodiquement quand le mod est actif (lectures légères mises en cache).
  if (frm.enabled && config.HISTORY_SAMPLE_S > 0) {
    const timers: NodeJS.Timeout[] = [];
    const pollChat = () => frm.fetchCached('getChatMessages', chatSchema, 30_000).then((r) => journal.observeChat(r.data)).catch(() => {});
    const pollSchematics = () => frm.fetchCached('getSchematics', schematicSchema, 5 * 60_000).then((r) => journal.observeSchematics(r.data)).catch(() => {});
    app.addHook('onReady', async () => {
      void pollChat();
      void pollSchematics();
      timers.push(setInterval(() => void pollChat(), 60_000), setInterval(() => void pollSchematics(), 10 * 60_000));
      for (const t of timers) t.unref?.();
    });
    app.addHook('onClose', async () => timers.forEach(clearInterval));
  }
  app.addHook('onClose', async () => history.stop());

  // Objets à collecter : relevé toutes les 30 s pendant qu'un joueur est en ligne (pour voir ce qu'il ramasse).
  const collectibles = deps.collectibles ?? new CollectiblesStore(path.join(config.stateDir, 'collectibles.json'));
  await collectibles.load();
  const notes = deps.notes ?? new NotesStore(path.join(config.stateDir, 'notes.json'));
  await notes.load();
  const factoryNames = new FactoryNamesStore(path.join(config.stateDir, 'factory-names.json'));
  await factoryNames.load();
  if (frm.enabled) {
    let timer: NodeJS.Timeout | undefined;
    app.addHook('onReady', async () => {
      timer = setInterval(() => {
        if (frm.isLive) void refreshCollectibles(frm, collectibles).catch(() => {});
      }, 30_000);
      timer.unref?.();
    });
    app.addHook('onClose', async () => clearInterval(timer));
  }

  app.setErrorHandler(errorHandler);

  const users = deps.users ?? new UserStore(path.join(config.stateDir, 'users.json'));
  await users.load();
  const boot = await users.bootstrap({
    username: config.ADMIN_USERNAME,
    displayName: config.ADMIN_DISPLAY_NAME,
    password: config.ADMIN_PASSWORD,
    reset: config.ADMIN_RESET,
  });
  const setup = new SetupCode(config.stateDir);
  if (boot === 'setup') {
    const code = await setup.open();
    app.log.warn(`First start: open HubKeeper and create the administrator account with this code: ${code}`);
  }
  // Tant que personne n'est là pour les recevoir, aucune notification ne part vers Discord ou ntfy.
  notifier.muted = () => setup.active;
  const invites = new InviteStore(path.join(config.stateDir, 'invites.json'));
  await invites.load();
  if (boot === 'created') app.log.info({ username: config.ADMIN_USERNAME }, 'Administrator account created');
  if (boot === 'reset') app.log.warn({ username: config.ADMIN_USERNAME }, 'Administrator password reset (ADMIN_RESET): set ADMIN_RESET=false again');
  await app.register(authPlugin, { config, users });
  // A reset is how access is taken back: whoever was signed in to this account must sign in again.
  if (boot === 'reset') app.sessions.destroyUser(users.findByUsername(config.ADMIN_USERNAME)!.id);

  app.get('/api/health', async () => ({ ok: true, name: 'hubkeeper', version: '0.1.1' }));

  await app.register(authRoutes, { prefix: '/api/auth', config, setup, invites });
  await app.register(statusRoutes, { prefix: '/api/server', config, client, tracker, idlePause, frm });
  await app.register(savesRoutes, { prefix: '/api/saves', config, client, tracker });
  await app.register(consoleRoutes, { prefix: '/api/console', client, tracker });
  await app.register(settingsRoutes, { prefix: '/api/settings', client, idlePause });
  await app.register(modsRoutes, { prefix: '/api/mods', config });
  await app.register(backupsRoutes, { prefix: '/api/backups', config });
  await app.register(dockerRoutes, { prefix: '/api/docker', docker, tracker });
  await app.register(factoryRoutes, { prefix: '/api/factory', frm, history, collectibles, factoryNames });
  await app.register(notesRoutes, { prefix: '/api/factory/notes', notes, frm });
  await app.register(journalRoutes, { prefix: '/api/journal' });
  await app.register(liveRoutes, { prefix: '/api/live', frm, gameStarts });
  await app.register(mapBackgroundRoutes, { prefix: '/api/factory/map-background', config });
  await app.register(gameIconsRoutes, { prefix: '/api/factory/icons', config });

  // Frontend compilé (SPA) : tout ce qui n'est pas /api renvoie index.html.
  const webDist = config.webDist;
  if (existsSync(path.join(webDist, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      // wildcard: true (défaut) sert les fichiers dynamiquement ; avec false, @fastify/static
      // fige la liste des fichiers au démarrage et un build ultérieur (nouveaux hashs) donne des 404.
      cacheControl: false, // on pose Cache-Control nous-mêmes ci-dessous
      index: ['index.html'],
      // Les assets portent un hash dans leur nom : cache long. index.html doit être revalidé
      // à chaque visite, sinon une mise à jour laisse une page blanche (anciens assets disparus).
      setHeaders: (res, filePath) => {
        res.header('Cache-Control', /[\\/]assets[\\/]/.test(filePath) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.code(404).send(errorBody('not_found', 'Unknown route', 404, 'backend'));
      }
      if (req.url.startsWith('/assets/')) {
        return reply.code(404).type('text/plain').send('Asset not found (outdated version? reload the page)');
      }
      return reply.header('Cache-Control', 'no-cache').type('text/html').sendFile('index.html');
    });
  } else {
    app.log.warn({ webDist }, 'Frontend not built: only /api routes are served');
    app.setNotFoundHandler(async (_req, reply) => reply.code(404).send(errorBody('not_found', 'Unknown route', 404, 'backend')));
  }

  return app;
}
