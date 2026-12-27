import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { SatisfactoryClient } from '../sfapi/client.js';

/**
 * Pause automatique gérée par le backend, avec deux déclencheurs qui partagent un seul état
 * (une seule pause « gérée » à la fois, levée dès qu'un joueur revient) :
 *
 * 1. Pause différée : après N jours sans aucun joueur.
 * 2. Pause sur arrêt de l'usine (« début de partie ») : quand quasiment plus rien ne produit
 *    (moins de X % des machines en production, d'après FRM) pendant M minutes et qu'aucun joueur
 *    n'est connecté. Si un joueur est en jeu, simple alerte. Si la production reprend avant
 *    l'échéance, le compteur repart à zéro.
 *
 * Dans les deux cas l'action est FG.DSAutoPause=True (le jeu se met en pause sans joueur),
 * jamais un arrêt du serveur. Limite : une fois en pause, FRM ne voit plus l'usine repartir ;
 * la pause n'est levée qu'au retour d'un joueur.
 */

export interface InactivityConfig {
  enabled: boolean;
  minutes: number;
  thresholdPct: number;
}

export interface Activity {
  producing: number;
  configured: number;
  at: string;
}

export type PauseReason = 'idle' | 'inactivity';

export interface IdlePauseState {
  /** Délai en jours ; 0 = désactivé. Prioritaire sur la variable d'env. */
  days: number | null;
  lastSeenPlayersAt: string | null;
  /** Vrai si c'est nous qui avons activé FG.DSAutoPause. */
  managedPause: boolean;
  managedPauseAt: string | null;
  pauseReason: PauseReason | null;
  lastCheckAt: string | null;
  lastError: string | null;
  inactivity: InactivityConfig;
  /** Début de la rupture d'activité en cours. */
  inactiveSince: string | null;
  /** Alerte « usine à l'arrêt avec joueurs en jeu » déjà émise pour cet épisode. */
  inactivityAlerted: boolean;
}

export interface IdlePauseStatus extends IdlePauseState {
  enabled: boolean;
  effectiveDays: number;
  idleSince: string | null;
  /** Date prévue de la pause différée, si le serveur reste vide. */
  pauseAt: string | null;
  /** Date prévue de la pause sur arrêt de l'usine, si rien ne repart et que personne ne vient. */
  inactivityPauseAt: string | null;
  activity: (Activity & { pct: number }) | null;
  players: number | null;
  running: boolean;
}

export type PauseEvent = 'paused' | 'released' | 'inactivity_alert' | 'inactivity_cleared';

export interface IdlePauseOptions {
  client: Pick<SatisfactoryClient, 'queryServerState' | 'applyServerOptions'>;
  stateFile: string;
  defaultDays: number;
  pollMs?: number;
  now?: () => number;
  /** Activité de l'usine (FRM) ; null si indisponible. */
  activity?: () => Activity | null;
  log?: { info: (o: unknown, m?: string) => void; warn: (o: unknown, m?: string) => void };
  onEvent?: (kind: PauseEvent, detail: string, reason?: PauseReason) => void;
}

const DAY_MS = 86_400_000;
const ACTIVITY_MAX_AGE_MS = 3 * 60_000;
export const DEFAULT_INACTIVITY: InactivityConfig = { enabled: false, minutes: 15, thresholdPct: 5 };

export class IdlePauseService {
  private state: IdlePauseState = {
    days: null,
    lastSeenPlayersAt: null,
    managedPause: false,
    managedPauseAt: null,
    pauseReason: null,
    lastCheckAt: null,
    lastError: null,
    inactivity: { ...DEFAULT_INACTIVITY },
    inactiveSince: null,
    inactivityAlerted: false,
  };
  private timer: NodeJS.Timeout | null = null;
  private readonly now: () => number;
  private readonly log: NonNullable<IdlePauseOptions['log']>;
  private loaded = false;
  private autoStart = false;
  private lastActivity: Activity | null = null;
  private lastPlayers: number | null = null;

  constructor(private readonly opts: IdlePauseOptions) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? { info: () => {}, warn: () => {} };
  }

  get effectiveDays(): number {
    return this.state.days ?? this.opts.defaultDays;
  }

  private get needed(): boolean {
    return this.effectiveDays > 0 || this.state.inactivity.enabled;
  }

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.opts.stateFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<IdlePauseState>;
      this.state = { ...this.state, ...parsed, inactivity: { ...DEFAULT_INACTIVITY, ...(parsed.inactivity ?? {}) } };
      if (this.state.managedPause && !this.state.pauseReason) this.state.pauseReason = 'idle';
    } catch {
      /* premier démarrage */
    }
    this.loaded = true;
  }

  private async save(): Promise<void> {
    const dir = path.dirname(this.opts.stateFile);
    await mkdir(dir, { recursive: true });
    const tmp = `${this.opts.stateFile}.tmp`;
    await writeFile(tmp, JSON.stringify(this.state, null, 2));
    await rename(tmp, this.opts.stateFile);
  }

  status(): IdlePauseStatus {
    const days = this.effectiveDays;
    const enabled = days > 0;
    const idleSince = this.state.lastSeenPlayersAt;
    const pauseAt = enabled && idleSince && !this.state.managedPause ? new Date(new Date(idleSince).getTime() + days * DAY_MS).toISOString() : null;
    const inc = this.state.inactivity;
    const inactivityPauseAt =
      inc.enabled && this.state.inactiveSince && !this.state.managedPause ? new Date(new Date(this.state.inactiveSince).getTime() + inc.minutes * 60_000).toISOString() : null;
    const a = this.lastActivity;
    return {
      ...this.state,
      enabled,
      effectiveDays: days,
      idleSince,
      pauseAt,
      inactivityPauseAt,
      activity: a ? { ...a, pct: a.configured > 0 ? Math.round((a.producing / a.configured) * 1000) / 10 : 0 } : null,
      players: this.lastPlayers,
      running: this.timer !== null,
    };
  }

  private refreshRunning(): void {
    if (!this.needed) this.stop();
    else if (this.autoStart) this.start();
  }

  async setDays(days: number | null): Promise<IdlePauseStatus> {
    this.state.days = days;
    await this.save();
    if (this.effectiveDays <= 0 && this.state.managedPause && this.state.pauseReason === 'idle') await this.releasePause('pause différée désactivée');
    this.refreshRunning();
    return this.status();
  }

  async setInactivity(patch: Partial<InactivityConfig>): Promise<IdlePauseStatus> {
    const next = { ...this.state.inactivity, ...patch };
    next.minutes = Math.min(240, Math.max(1, Math.round(next.minutes)));
    next.thresholdPct = Math.min(100, Math.max(0, next.thresholdPct));
    this.state.inactivity = next;
    if (!next.enabled) {
      this.state.inactiveSince = null;
      this.state.inactivityAlerted = false;
      if (this.state.managedPause && this.state.pauseReason === 'inactivity') await this.releasePause('pause sur arrêt de l’usine désactivée');
    }
    await this.save();
    this.refreshRunning();
    return this.status();
  }

  /** Démarre la surveillance si l'un des déclencheurs est actif. */
  startIfEnabled(): void {
    this.autoStart = true;
    if (this.needed) this.start();
  }

  start(): void {
    if (this.timer) return;
    const poll = this.opts.pollMs ?? 60_000;
    this.timer = setInterval(() => void this.tick(), poll);
    this.timer.unref?.();
    void this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Activité fraîche de l'usine, ou null (mod absent, relevé trop ancien, aucune machine). */
  private readActivity(nowMs: number): Activity | null {
    const a = this.opts.activity?.() ?? null;
    if (!a || a.configured <= 0) return null;
    if (nowMs - new Date(a.at).getTime() > ACTIVITY_MAX_AGE_MS) return null;
    return a;
  }

  /** Une itération de surveillance (exposée pour les tests). */
  async tick(): Promise<void> {
    if (!this.loaded) await this.load();
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    let players: number;
    try {
      const s = await this.opts.client.queryServerState(8_000);
      players = s.isGameRunning ? s.numConnectedPlayers : 0;
      this.state.lastError = null;
    } catch (err) {
      // Serveur injoignable (redémarrage, chargement) : on ne décide rien.
      this.state.lastError = err instanceof Error ? err.message : String(err);
      this.state.lastCheckAt = nowIso;
      return;
    }
    this.state.lastCheckAt = nowIso;
    this.lastPlayers = players;

    // --- suivi de l'activité de l'usine
    const inc = this.state.inactivity;
    const activity = inc.enabled ? this.readActivity(nowMs) : null;
    this.lastActivity = activity;
    if (!inc.enabled) {
      this.state.inactiveSince = null;
      this.state.inactivityAlerted = false;
    } else if (activity) {
      const inactive = (activity.producing / activity.configured) * 100 < inc.thresholdPct || activity.producing === 0;
      if (inactive) this.state.inactiveSince ??= nowIso;
      else if (this.state.inactiveSince) {
        if (this.state.inactivityAlerted) this.opts.onEvent?.('inactivity_cleared', `${activity.producing}/${activity.configured} machines en production`);
        this.state.inactiveSince = null;
        this.state.inactivityAlerted = false;
      }
    }
    const inactiveMs = this.state.inactiveSince ? nowMs - new Date(this.state.inactiveSince).getTime() : 0;
    const sustained = inc.enabled && this.state.inactiveSince !== null && inactiveMs >= inc.minutes * 60_000;
    const activityText = activity ? ` (${activity.producing}/${activity.configured} machines en production)` : '';

    if (players > 0) {
      this.state.lastSeenPlayersAt = nowIso;
      if (this.state.managedPause) await this.releasePause('un joueur est connecté');
      if (sustained && !this.state.inactivityAlerted) {
        this.state.inactivityAlerted = true;
        this.opts.onEvent?.('inactivity_alert', `L’usine est à l’arrêt depuis ${Math.floor(inactiveMs / 60_000)} min${activityText} ; ${players} joueur(s) en jeu, pas de pause.`);
      }
      await this.save();
      return;
    }

    if (!this.state.lastSeenPlayersAt) {
      // Première observation : on part de maintenant, jamais de pause différée immédiate après l'installation.
      this.state.lastSeenPlayersAt = nowIso;
    }

    if (this.state.managedPause) {
      await this.save();
      return;
    }

    if (sustained) {
      await this.pause('inactivity', nowIso, `Usine à l’arrêt depuis ${Math.floor(inactiveMs / 60_000)} min${activityText} et aucun joueur connecté`);
    } else {
      const days = this.effectiveDays;
      const idleMs = nowMs - new Date(this.state.lastSeenPlayersAt).getTime();
      if (days > 0 && idleMs >= days * DAY_MS) await this.pause('idle', nowIso, `Aucun joueur depuis ${Math.floor(idleMs / DAY_MS)} jours`);
    }
    await this.save();
  }

  private async pause(reason: PauseReason, at: string, detail: string): Promise<void> {
    try {
      await this.opts.client.applyServerOptions({ 'FG.DSAutoPause': 'True' });
      this.state.managedPause = true;
      this.state.managedPauseAt = at;
      this.state.pauseReason = reason;
      this.log.warn({ reason, detail }, 'Pause automatique activée');
      this.opts.onEvent?.('paused', detail, reason);
    } catch (err) {
      this.state.lastError = `Activation de la pause impossible : ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  private async releasePause(reason: string): Promise<void> {
    const was = this.state.pauseReason ?? undefined;
    try {
      await this.opts.client.applyServerOptions({ 'FG.DSAutoPause': 'False' });
      this.state.managedPause = false;
      this.state.managedPauseAt = null;
      this.state.pauseReason = null;
      this.state.inactiveSince = null;
      this.state.inactivityAlerted = false;
      this.log.info({ reason }, 'Pause automatique désactivée');
      this.opts.onEvent?.('released', reason, was);
    } catch (err) {
      this.state.lastError = `Désactivation de la pause impossible : ${err instanceof Error ? err.message : String(err)}`;
    }
    await this.save();
  }
}
