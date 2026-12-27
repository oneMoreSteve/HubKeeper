import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FrmChat, FrmSchematic } from '../frm/schemas.js';
import type { PlayerView } from '../frm/types.js';
import type { ServerGameState } from '../sfapi/types.js';
import type { AlertEvent } from './factoryAlerts.js';

export type JournalKind = 'server' | 'session' | 'player' | 'progress' | 'alert' | 'chat' | 'save' | 'admin' | 'pause';
export type JournalLevel = 'info' | 'success' | 'warning' | 'critical';

export interface JournalEvent {
  id: string;
  at: number;
  kind: JournalKind;
  level: JournalLevel;
  title: string;
  detail?: string;
  actor?: string;
}

export const JOURNAL_KINDS: JournalKind[] = ['server', 'session', 'player', 'progress', 'alert', 'chat', 'save', 'admin', 'pause'];

interface Persisted {
  events: JournalEvent[];
  purchased?: string[];
  chatKeys?: string[];
  openAlerts?: Record<string, string>;
}

const phaseNumber = (p: string) => Number(p.match(/Phase_(\d+)/i)?.[1] ?? NaN);
const schematicLabel = (p: string) => p.match(/Schematic_(\d+-\d+)/i)?.[1] ?? '';

/**
 * Journal de partie : chronologie persistée des événements (2000 derniers).
 * Alimenté par l'historique (état du jeu), le mod FRM (joueurs nommés, paliers, chat),
 * les alertes et les actions faites depuis le portail.
 */
export class JournalService {
  private events: JournalEvent[] = [];
  private lastGame: ServerGameState | null | undefined = undefined;
  private lastKnown: ServerGameState | null = null;
  private onlinePlayers: Set<string> | null = null;
  private deadPlayers: Set<string> | null = null;
  private purchased: Set<string> | null = null;
  private chatKeys: string[] = [];
  /** Alertes signalées et pas encore rétablies (clé → titre) : évite les doublons après un redémarrage. */
  private openAlerts = new Map<string, string>();
  private saveTimer: NodeJS.Timeout | null = null;
  /** Vrai dès que FRM fournit les noms : on cesse alors de journaliser les simples comptes. */
  private namedPlayers = false;
  private readonly now: () => number;
  private readonly listeners = new Set<(e: JournalEvent) => void>();

  /** Abonnement aux nouvelles entrées (diffusion en direct). */
  subscribe(fn: (e: JournalEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  constructor(private readonly opts: { file: string; max?: number; now?: () => number }) {
    this.now = opts.now ?? Date.now;
  }

  async load(): Promise<void> {
    try {
      const d = JSON.parse(await readFile(this.opts.file, 'utf8')) as Persisted;
      this.events = Array.isArray(d.events) ? d.events : [];
      if (Array.isArray(d.purchased)) this.purchased = new Set(d.purchased);
      this.chatKeys = Array.isArray(d.chatKeys) ? d.chatKeys : [];
      this.openAlerts = new Map(Object.entries(d.openAlerts ?? {}));
    } catch {
      /* premier démarrage */
    }
  }

  async save(): Promise<void> {
    await mkdir(path.dirname(this.opts.file), { recursive: true });
    const tmp = `${this.opts.file}.tmp`;
    const data: Persisted = { events: this.events, purchased: this.purchased ? [...this.purchased] : undefined, chatKeys: this.chatKeys, openAlerts: Object.fromEntries(this.openAlerts) };
    await writeFile(tmp, JSON.stringify(data));
    await rename(tmp, this.opts.file);
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save().catch(() => {});
    }, 2000);
    this.saveTimer.unref?.();
  }

  async flush(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    await this.save().catch(() => {});
  }

  add(e: Omit<JournalEvent, 'id' | 'at'> & { at?: number }): JournalEvent {
    const ev: JournalEvent = { id: randomUUID(), at: e.at ?? this.now(), kind: e.kind, level: e.level, title: e.title, ...(e.detail ? { detail: e.detail } : {}), ...(e.actor ? { actor: e.actor } : {}) };
    this.events.push(ev);
    this.events.sort((a, b) => a.at - b.at);
    const max = this.opts.max ?? 2000;
    if (this.events.length > max) this.events.splice(0, this.events.length - max);
    this.scheduleSave();
    for (const fn of this.listeners) {
      try {
        fn(ev);
      } catch {
        /* abonné défaillant ignoré */
      }
    }
    return ev;
  }

  list(opts: { limit?: number; kinds?: JournalKind[]; since?: number } = {}): JournalEvent[] {
    let list = this.events;
    if (opts.kinds?.length) list = list.filter((e) => opts.kinds!.includes(e.kind));
    if (opts.since) list = list.filter((e) => e.at >= opts.since!);
    return list.slice(-(opts.limit ?? 200)).reverse();
  }

  // ------------------------------------------------------------ observateurs

  observeGameState(s: ServerGameState | null, at = this.now()): void {
    const prevRaw = this.lastGame;
    this.lastGame = s;
    const prev = this.lastKnown;
    if (s) this.lastKnown = s;
    if (prevRaw === undefined) return; // première observation : référence, pas d'événement
    if (!prevRaw && s) this.add({ at, kind: 'server', level: 'success', title: 'Serveur de nouveau en ligne', detail: s.activeSessionName ? `Session « ${s.activeSessionName} »` : undefined });
    if (prevRaw && !s) this.add({ at, kind: 'server', level: 'warning', title: 'Serveur injoignable' });
    // Les écarts se mesurent par rapport au dernier état connu, même à travers une coupure.
    if (!prev || !s) return;
    if (s.activeSessionName && prev.activeSessionName !== s.activeSessionName) this.add({ at, kind: 'session', level: 'info', title: `Session chargée : « ${s.activeSessionName} »` });
    if (!this.namedPlayers && prev.numConnectedPlayers !== s.numConnectedPlayers) {
      const diff = s.numConnectedPlayers - prev.numConnectedPlayers;
      this.add({ at, kind: 'player', level: 'info', title: diff > 0 ? `${diff > 1 ? `${diff} joueurs connectés` : 'Un joueur s’est connecté'}` : `${-diff > 1 ? `${-diff} joueurs déconnectés` : 'Un joueur s’est déconnecté'}`, detail: `${s.numConnectedPlayers} / ${s.playerLimit} en ligne` });
    }
    if (s.techTier > prev.techTier) this.add({ at, kind: 'progress', level: 'success', title: `Tier technologique ${s.techTier} atteint` });
    if (s.activeSchematic && s.activeSchematic !== prev.activeSchematic && s.activeSchematic !== 'None') {
      const lbl = schematicLabel(s.activeSchematic);
      this.add({ at, kind: 'progress', level: 'info', title: `Nouveau palier sélectionné au HUB${lbl ? ` (${lbl})` : ''}` });
    }
    const pp = phaseNumber(prev.gamePhase);
    const np = phaseNumber(s.gamePhase);
    if (Number.isFinite(np) && np !== pp) this.add({ at, kind: 'progress', level: 'success', title: `Ascenseur spatial : phase ${np}` });
    if (prev.isGamePaused !== s.isGamePaused) this.add({ at, kind: 'pause', level: 'info', title: s.isGamePaused ? 'Partie en pause' : 'La partie reprend' });
  }

  observePlayers(players: PlayerView[], at = this.now()): void {
    this.namedPlayers = true;
    const online = new Set(players.filter((p) => p.online).map((p) => p.name));
    const prev = this.onlinePlayers;
    this.onlinePlayers = online;
    const dead = new Set(players.filter((p) => p.online && p.dead).map((p) => p.name));
    const prevDead = this.deadPlayers;
    this.deadPlayers = dead;
    if (prevDead) for (const n of dead) if (!prevDead.has(n)) this.add({ at, kind: 'player', level: 'warning', title: `${n} est mort·e`, actor: n });
    if (!prev) {
      // Premier relevé après un démarrage du portail : on recolle avec l'historique (sessions des joueurs).
      const lastState = new Map<string, 'in' | 'out'>();
      for (const e of this.events) {
        if (e.kind !== 'player' || !e.actor) continue;
        if (/ s’est connecté·e$/.test(e.title)) lastState.set(e.actor, 'in');
        else if (/ s’est déconnecté·e$/.test(e.title)) lastState.set(e.actor, 'out');
      }
      for (const n of online) if (lastState.get(n) !== 'in') this.add({ at, kind: 'player', level: 'info', title: `${n} s’est connecté·e`, detail: 'déjà en jeu au démarrage du portail', actor: n });
      for (const [n, st] of lastState) if (st === 'in' && !online.has(n)) this.add({ at, kind: 'player', level: 'info', title: `${n} s’est déconnecté·e`, detail: 'parti·e pendant l’arrêt du portail (heure approximative)', actor: n });
      return;
    }
    for (const n of online) if (!prev.has(n)) this.add({ at, kind: 'player', level: 'info', title: `${n} s’est connecté·e`, actor: n });
    for (const n of prev) if (!online.has(n)) this.add({ at, kind: 'player', level: 'info', title: `${n} s’est déconnecté·e`, actor: n });
  }

  observeAlert(t: AlertEvent): void {
    if (!t.alert.notify) return;
    const at = new Date(t.at).getTime();
    const key = t.alert.key;
    if (t.kind === 'raised') {
      if (this.openAlerts.has(key)) return; // déjà signalée (redémarrage du backend)
      this.openAlerts.set(key, t.alert.title);
      this.add({ at, kind: 'alert', level: t.alert.level === 'critical' ? 'critical' : 'warning', title: t.alert.title, detail: t.alert.message });
    } else if (this.openAlerts.delete(key)) {
      this.add({ at, kind: 'alert', level: 'success', title: `Rétabli : ${t.alert.title}` });
    }
  }

  /** Ferme les alertes restées ouvertes qui ne sont plus en cours (rétablies pendant un arrêt du backend). */
  reconcileAlerts(current: { key: string; notify: boolean }[], at = this.now()): void {
    const live = new Set(current.filter((a) => a.notify).map((a) => a.key));
    for (const [key, title] of [...this.openAlerts]) {
      if (live.has(key)) continue;
      this.openAlerts.delete(key);
      this.add({ at, kind: 'alert', level: 'success', title: `Rétabli : ${title}` });
    }
  }

  observeSchematics(list: FrmSchematic[], at = this.now()): void {
    const bought = new Set(list.filter((s) => s.Purchased).map((s) => s.ID || s.ClassName));
    const prev = this.purchased;
    this.purchased = bought;
    this.scheduleSave();
    if (!prev) return;
    for (const s of list) {
      const id = s.ID || s.ClassName;
      if (!s.Purchased || prev.has(id)) continue;
      const kind = s.Type === 'Milestone' ? `Palier ${s.TechTier} débloqué` : s.Type === 'M.A.M.' ? 'Recherche M.A.M. terminée' : s.Type === 'Alternate' ? 'Recette alternative débloquée' : `${s.Type || 'Schéma'} débloqué`;
      this.add({ at, kind: 'progress', level: 'success', title: `${kind} : ${s.Name}` });
    }
  }

  observeChat(messages: FrmChat[]): void {
    const known = new Set(this.chatKeys);
    for (const m of messages) {
      const key = `${m.TimeStamp}|${m.Sender}|${m.Message}`;
      if (known.has(key) || !m.Message) continue;
      known.add(key);
      this.chatKeys.push(key);
      const at = m.TimeStamp > 0 ? m.TimeStamp * 1000 : this.now();
      const who = m.Type === 'Ada' ? 'A.D.A.' : m.Type === 'System' ? 'Système' : m.Sender;
      this.add({ at, kind: 'chat', level: 'info', title: m.Message, actor: who });
    }
    if (this.chatKeys.length > 500) this.chatKeys.splice(0, this.chatKeys.length - 500);
    this.scheduleSave();
  }
}
