import { z } from 'zod';
import {
  toCircuitView,
  toGeneratorView,
  toMachineView,
  toPlayerView,
  toProdStatView,
  toSwitchView,
} from '../frm/normalize.js';
import {
  frmFactorySchema,
  frmGeneratorSchema,
  frmPlayerSchema,
  frmPowerSchema,
  frmProdStatSchema,
  frmSessionInfoSchema,
  frmSwitchSchema,
  type CircuitView,
  type FrmSessionInfo,
  type GeneratorView,
  type MachineView,
  type PlayerView,
  type ProdStatView,
  type SwitchView,
} from '../frm/types.js';
import { ActivityTracker, classifyMachine } from '../frm/faults.js';
import { SatisfactoryApiError, SatisfactoryUnreachableError } from '../sfapi/errors.js';
import { AlertEngine, type Alert, type AlertEvent } from './factoryAlerts.js';
import type { Notifier } from './notifier.js';
import { translateFrm, UNTRANSLATED_ENDPOINTS } from '../i18n/fr.js';

export interface FrmClient {
  frm(endpoint: string, data?: Record<string, unknown>, token?: string): Promise<unknown>;
}

export interface FrmServiceOptions {
  client: FrmClient;
  enabled: boolean;
  token?: string;
  powerPollMs?: number;
  factoryPollMs?: number;
  playersPollMs?: number;
  /** Rythmes « en direct » quand au moins un joueur est en ligne (0 = désactivé). */
  livePowerPollMs?: number;
  liveFactoryPollMs?: number;
  livePlayersPollMs?: number;
  notifier?: Notifier;
  log?: { info: (o: unknown, m?: string) => void; warn: (o: unknown, m?: string) => void };
  now?: () => number;
  onPlayers?: (players: PlayerView[]) => void;
  onAlert?: (t: AlertEvent) => void;
  onAlertsSnapshot?: (current: Alert[]) => void;
}

export type FrmTopic = 'power' | 'factory' | 'players';
export type FrmListener = (topic: FrmTopic) => void;

export type FrmAvailability = 'disabled' | 'unknown' | 'available' | 'unavailable';

export interface Stamped<T> {
  data: T;
  at: string;
}

export interface FactoryOverview {
  availability: FrmAvailability;
  reason: string | null;
  lastCheckAt: string | null;
  session: Stamped<FrmSessionInfo> | null;
  power: Stamped<CircuitView[]> | null;
  generators: Stamped<GeneratorView[]> | null;
  machines: Stamped<{ total: number; producing: number; paused: number; stopped: number; byProblem: Record<string, number> }> | null;
  production: Stamped<ProdStatView[]> | null;
  players: Stamped<PlayerView[]> | null;
  alerts: Alert[];
  events: AlertEvent[];
  notifierEnabled: boolean;
  /** Relevés rapprochés en cours (au moins un joueur en ligne). */
  live: { active: boolean; powerS: number; factoryS: number; playersS: number };
}

/**
 * Lit les données du mod Ficsit Remote Monitoring à travers le port API du jeu.
 * Par ce chemin, chaque endpoint s'exécute sur le thread de jeu : on sonde à intervalle
 * modéré et on sert les instantanés en cache, jamais de requête directe depuis le navigateur.
 */
export class FrmService {
  private availability: FrmAvailability;
  private reason: string | null = null;
  private lastCheckAt: string | null = null;
  private session: Stamped<FrmSessionInfo> | null = null;
  private power: Stamped<CircuitView[]> | null = null;
  private generators: Stamped<GeneratorView[]> | null = null;
  private machines: Stamped<MachineView[]> | null = null;
  private production: Stamped<ProdStatView[]> | null = null;
  private players: Stamped<PlayerView[]> | null = null;
  private switches: Stamped<SwitchView[]> | null = null;
  private timers = new Map<FrmTopic, NodeJS.Timeout>();
  private running = false;
  private live = false;
  private readonly listeners = new Set<FrmListener>();
  private readonly alerts = new AlertEngine();
  private readonly activity = new ActivityTracker();
  private readonly log: NonNullable<FrmServiceOptions['log']>;
  private readonly now: () => number;
  private consecutiveFailures = 0;
  private readonly cache = new Map<string, { at: number; data: unknown[]; pending?: Promise<unknown[]> }>();

  constructor(private readonly opts: FrmServiceOptions) {
    this.availability = opts.enabled ? 'unknown' : 'disabled';
    this.log = opts.log ?? { info: () => {}, warn: () => {} };
    this.now = opts.now ?? Date.now;
  }

  get enabled(): boolean {
    return this.opts.enabled;
  }

  /**
   * Sondage adaptatif : rythme rapproché tant qu'un joueur est en ligne (retour immédiat
   * pendant les réglages en jeu), rythme lent sinon pour ménager le thread de jeu.
   */
  start(): void {
    if (!this.opts.enabled || this.running) return;
    this.running = true;
    for (const topic of ['players', 'power', 'factory'] as const) void this.run(topic);
  }

  stop(): void {
    this.running = false;
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  /** Abonnement aux nouveaux relevés (diffusion en direct vers les navigateurs). */
  subscribe(fn: FrmListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get isLive(): boolean {
    return this.live;
  }

  private intervalMs(topic: FrmTopic): number {
    const o = this.opts;
    const slow = { power: o.powerPollMs ?? 15_000, factory: o.factoryPollMs ?? 60_000, players: o.playersPollMs ?? 30_000 }[topic];
    if (!this.live) return slow;
    const fast = { power: o.livePowerPollMs ?? 3_000, factory: o.liveFactoryPollMs ?? 5_000, players: o.livePlayersPollMs ?? 5_000 }[topic];
    return fast > 0 ? Math.min(fast, slow) : slow;
  }

  private async run(topic: FrmTopic): Promise<void> {
    const prev = this.timers.get(topic);
    if (prev) clearTimeout(prev);
    this.timers.delete(topic);
    if (!this.running) return;
    if (topic === 'power') await this.pollPower();
    else if (topic === 'factory') await this.pollFactory();
    else await this.pollPlayers();
    if (!this.running || this.timers.has(topic)) return;
    const t = setTimeout(() => void this.run(topic), this.intervalMs(topic));
    t.unref?.();
    this.timers.set(topic, t);
  }

  private emit(topic: FrmTopic): void {
    for (const fn of this.listeners) {
      try {
        fn(topic);
      } catch {
        /* un abonné défaillant ne bloque pas les autres */
      }
    }
  }

  private setLive(live: boolean): void {
    if (live === this.live) return;
    this.live = live;
    this.log.info({ live }, live ? 'Joueur en ligne : relevés en direct' : 'Aucun joueur : relevés espacés');
    // En passant en direct, on relève tout de suite ; en repassant au rythme lent, on replanifie.
    if (this.running) for (const topic of ['power', 'factory'] as const) {
      if (live) void this.run(topic);
      else {
        const t = this.timers.get(topic);
        if (t) {
          clearTimeout(t);
          const n = setTimeout(() => void this.run(topic), this.intervalMs(topic));
          n.unref?.();
          this.timers.set(topic, n);
        }
      }
    }
  }

  // ------------------------------------------------------------ lecture

  private stamp<T>(data: T): Stamped<T> {
    return { data, at: new Date(this.now()).toISOString() };
  }

  private async read<T>(endpoint: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T[]> {
    const raw = await this.opts.client.frm(endpoint);
    // Noms du jeu en français (le serveur dédié ne connaît que l'anglais).
    if (!UNTRANSLATED_ENDPOINTS.has(endpoint)) translateFrm(raw);
    const arr = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && 'data' in (raw as object) ? (raw as { data: unknown }).data : raw;
    const list = Array.isArray(arr) ? arr : arr === undefined || arr === null ? [] : [arr];
    const out: T[] = [];
    for (const item of list) {
      const p = schema.safeParse(item);
      if (p.success) out.push(p.data);
    }
    this.markAvailable();
    return out;
  }

  private markAvailable(): void {
    this.availability = 'available';
    this.reason = null;
    this.consecutiveFailures = 0;
    this.lastCheckAt = new Date(this.now()).toISOString();
  }

  private handleError(err: unknown, what: string): void {
    this.lastCheckAt = new Date(this.now()).toISOString();
    if (err instanceof SatisfactoryUnreachableError) {
      // Serveur hors ligne / en chargement : on garde les derniers instantanés, pas de verdict sur le mod.
      this.reason = 'Serveur de jeu injoignable';
      return;
    }
    this.consecutiveFailures++;
    if (err instanceof SatisfactoryApiError) {
      this.availability = 'unavailable';
      this.reason =
        err.httpStatus === 404 || /unknown|not found|introuvable/i.test(err.message)
          ? 'Le mod Ficsit Remote Monitoring ne répond pas sur le port API : il n’est probablement pas installé sur le serveur.'
          : `Réponse du serveur : ${err.errorCode} ${err.message}`;
    } else {
      this.reason = `${what} : ${err instanceof Error ? err.message : String(err)}`;
      if (this.consecutiveFailures >= 3) this.availability = 'unavailable';
    }
  }

  async pollPower(): Promise<void> {
    try {
      const [power, generators] = await Promise.all([this.read('getPower', frmPowerSchema), this.read('getGenerators', frmGeneratorSchema)]);
      this.power = this.stamp(power.map(toCircuitView));
      this.generators = this.stamp(generators.map(toGeneratorView));
      this.refreshAlerts();
      this.emit('power');
    } catch (err) {
      this.handleError(err, 'getPower');
    }
  }

  async pollFactory(): Promise<void> {
    try {
      const [factory, prod, switches, session] = await Promise.all([
        this.read('getFactory', frmFactorySchema),
        this.read('getProdStats', frmProdStatSchema).catch(() => []),
        this.read('getSwitches', frmSwitchSchema).catch(() => []),
        this.read('getSessionInfo', frmSessionInfoSchema).catch(() => []),
      ]);
      const now = this.now();
      this.activity.keep(new Set(factory.map((m) => m.ID)));
      this.machines = this.stamp(
        factory.map((m) => {
          const c = classifyMachine(m);
          return toMachineView(m, { ...c, problems: this.activity.refine(m, c, now, this.live) });
        }),
      );
      this.production = this.stamp(prod.map(toProdStatView));
      this.switches = this.stamp(switches.map(toSwitchView));
      if (session[0]) this.session = this.stamp(session[0]);
      this.refreshAlerts();
      this.emit('factory');
    } catch (err) {
      this.handleError(err, 'getFactory');
    }
  }

  /**
   * Lecture rapide des positions des joueurs pour la carte en direct : met à jour l'instantané
   * sans déclencher la diffusion générale (pas d'envoi de la vue d'ensemble à chaque seconde).
   */
  async readPlayersLive(): Promise<Stamped<PlayerView[]> | null> {
    if (!this.opts.enabled) return null;
    try {
      const players = await this.read('getPlayer', frmPlayerSchema);
      this.players = this.stamp(players.map(toPlayerView));
      return this.players;
    } catch (err) {
      this.handleError(err, 'getPlayer');
      return null;
    }
  }

  async pollPlayers(): Promise<void> {
    try {
      const players = await this.read('getPlayer', frmPlayerSchema);
      this.players = this.stamp(players.map(toPlayerView));
      this.opts.onPlayers?.(this.players.data);
      this.emit('players');
      this.setLive(this.players.data.some((p) => p.online));
    } catch (err) {
      this.handleError(err, 'getPlayer');
    }
  }

  /** Sonde tout d'un coup (tests, ou rafraîchissement manuel). */
  async pollAll(): Promise<void> {
    await Promise.all([this.pollPower(), this.pollFactory(), this.pollPlayers()]);
  }

  private refreshAlerts(): void {
    const transitions = this.alerts.update(
      { circuits: this.power?.data ?? [], generators: this.generators?.data ?? [], machines: this.machines?.data ?? null },
      new Date(this.now()).toISOString(),
    );
    queueMicrotask(() => this.opts.onAlertsSnapshot?.(this.alerts.current()));
    for (const t of transitions) {
      this.opts.onAlert?.(t);
      if (!t.alert.notify) continue;
      this.log[t.alert.level === 'info' ? 'info' : 'warn']({ key: t.alert.key, kind: t.kind }, t.alert.title);
      if (!this.opts.notifier) continue;
      if (t.kind === 'raised') {
        void this.opts.notifier.send({ title: t.alert.title, message: t.alert.message, level: t.alert.level, at: t.at, key: t.alert.key });
      } else if (t.alert.level === 'critical') {
        void this.opts.notifier.send({ title: `Rétabli : ${t.alert.title}`, message: 'Le problème n’est plus détecté.', level: 'info', at: t.at, key: t.alert.key });
      }
    }
  }

  /**
   * Lecture à la demande avec cache : utilisée par les vues consultées ponctuellement
   * (objectifs, stocks, logistique…). Rien n'est demandé au jeu tant que personne ne regarde,
   * et plusieurs visiteurs simultanés partagent la même requête.
   */
  async fetchCached<T>(endpoint: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, ttlMs: number): Promise<Stamped<T[]>> {
    if (!this.opts.enabled) throw new Error('Intégration Ficsit Remote Monitoring désactivée');
    const now = this.now();
    const hit = this.cache.get(endpoint);
    if (hit && now - hit.at < ttlMs && !hit.pending) return { data: hit.data as T[], at: new Date(hit.at).toISOString() };
    if (hit?.pending) {
      const data = (await hit.pending) as T[];
      return { data, at: new Date(this.cache.get(endpoint)?.at ?? now).toISOString() };
    }
    const pending = this.read(endpoint, schema) as Promise<unknown[]>;
    this.cache.set(endpoint, { at: hit?.at ?? 0, data: hit?.data ?? [], pending });
    try {
      const data = await pending;
      this.cache.set(endpoint, { at: this.now(), data });
      return { data: data as T[], at: new Date(this.now()).toISOString() };
    } catch (err) {
      if (hit && hit.at > 0) {
        this.cache.set(endpoint, { at: hit.at, data: hit.data });
        return { data: hit.data as T[], at: new Date(hit.at).toISOString() };
      }
      this.cache.delete(endpoint);
      throw err;
    }
  }

  /** Lecture brute (sans schéma) mise en cache, pour les normaliseurs qui ont besoin des champs annexes. */
  async fetchRawCached(endpoint: string, ttlMs: number): Promise<Stamped<unknown[]>> {
    return this.fetchCached(endpoint, z.unknown(), ttlMs);
  }

  latestMachines(): Stamped<MachineView[]> | null {
    return this.machines;
  }

  latestGenerators(): Stamped<GeneratorView[]> | null {
    return this.generators;
  }

  latestPlayers(): Stamped<PlayerView[]> | null {
    return this.players;
  }

  latestPower(): Stamped<CircuitView[]> | null {
    return this.power;
  }

  latestProduction(): Stamped<ProdStatView[]> | null {
    return this.production;
  }

  // ------------------------------------------------------------ exposition

  overview(): FactoryOverview {
    const m = this.machines?.data;
    const byProblem: Record<string, number> = {};
    if (m) for (const x of m) for (const p of x.problems) byProblem[p] = (byProblem[p] ?? 0) + 1;
    return {
      availability: this.availability,
      reason: this.reason,
      lastCheckAt: this.lastCheckAt,
      session: this.session,
      power: this.power,
      generators: this.generators,
      machines: m
        ? {
            data: {
              total: m.length,
              producing: m.filter((x) => x.isProducing).length,
              paused: m.filter((x) => x.isPaused).length,
              stopped: m.filter((x) => x.isConfigured && !x.isPaused && !x.isProducing).length,
              byProblem,
            },
            at: this.machines!.at,
          }
        : null,
      production: this.production,
      players: this.players,
      alerts: this.alerts.current(),
      events: this.alerts.history(30),
      notifierEnabled: Boolean(this.opts.notifier?.enabled),
      live: { active: this.live, powerS: this.intervalMs('power') / 1000, factoryS: this.intervalMs('factory') / 1000, playersS: this.intervalMs('players') / 1000 },
    };
  }

  machineList(): Stamped<MachineView[]> | null {
    return this.machines;
  }

  switchList(): Stamped<SwitchView[]> | null {
    return this.switches;
  }

  currentAlerts(): Alert[] {
    return this.alerts.current();
  }

  // ------------------------------------------------------------ actions (token FRM requis)

  async setMachineEnabled(id: string, enabled: boolean): Promise<unknown> {
    const r = await this.opts.client.frm('setEnabled', { ID: id, status: enabled }, this.opts.token);
    void this.pollFactory();
    return r;
  }

  async setSwitch(id: string, patch: { status?: boolean; priority?: number; name?: string }): Promise<unknown> {
    const r = await this.opts.client.frm('setSwitches', { ID: id, ...patch }, this.opts.token);
    void this.pollFactory();
    void this.pollPower();
    return r;
  }

  async sendChat(message: string): Promise<unknown> {
    return this.opts.client.frm('sendChatMessage', { message }, this.opts.token);
  }

  /** Ping mondial en jeu à une position (créé au nom du premier joueur connecté). */
  async createPing(x: number, y: number, z: number): Promise<unknown> {
    return this.opts.client.frm('createPing', { x, y, z }, this.opts.token);
  }
}
