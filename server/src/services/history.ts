import { enName } from '../i18n/translate.js';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ServerGameState } from '../sfapi/types.js';
import type { FrmService } from './frm.js';

/**
 * Échantillon d'historique (clés courtes : le fichier garde 7 jours).
 * on : serveur joignable (0/1, moyenne sur les points agrégés) · pl : joueurs · tick : ticks/s
 * pz : partie en pause · prod/cons/cap : MW · batt : % moyen des batteries
 * mp/mt : machines en production / total · it : article → [production, consommation] /min
 */
export interface Sample {
  t: number;
  on: number;
  pl: number;
  tick: number;
  pz: number;
  prod?: number;
  cons?: number;
  cap?: number;
  batt?: number;
  mp?: number;
  mt?: number;
  it?: Record<string, [number, number]>;
}

export type HistoryRange = '24h' | '7d';

export interface HistoryOptions {
  client: { queryServerState(timeoutMs?: number): Promise<ServerGameState> };
  frm?: Pick<FrmService, 'enabled' | 'latestPower' | 'latestMachines' | 'latestProduction'>;
  file: string;
  sampleMs?: number;
  now?: () => number;
  /** Appelé à chaque relevé avec l'état du jeu (null si injoignable) : alimente le journal. */
  onGameState?: (state: ServerGameState | null, at: number) => void;
  log?: { warn: (o: unknown, m?: string) => void };
}

const FINE_MAX = 24 * 60;
const COARSE_EVERY = 10;
const COARSE_MAX = 7 * 24 * 6;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Moyenne d'un paquet d'échantillons (pour la résolution 10 min). */
export function averageSamples(samples: Sample[]): Sample {
  const n = samples.length;
  const avg = (pick: (s: Sample) => number | undefined): number | undefined => {
    const vals = samples.map(pick).filter((v): v is number => typeof v === 'number');
    return vals.length ? r1(vals.reduce((a, b) => a + b, 0) / vals.length) : undefined;
  };
  const items: Record<string, [number, number]> = {};
  const names = new Set(samples.flatMap((s) => Object.keys(s.it ?? {})));
  for (const name of names) {
    const withItem = samples.filter((s) => s.it?.[name]);
    items[name] = [r1(withItem.reduce((a, s) => a + s.it![name]![0], 0) / withItem.length), r1(withItem.reduce((a, s) => a + s.it![name]![1], 0) / withItem.length)];
  }
  const out: Sample = { t: samples[n - 1]!.t, on: avg((s) => s.on) ?? 0, pl: avg((s) => s.pl) ?? 0, tick: avg((s) => s.tick) ?? 0, pz: avg((s) => s.pz) ?? 0 };
  for (const k of ['prod', 'cons', 'cap', 'batt', 'mp', 'mt'] as const) {
    const v = avg((s) => s[k]);
    if (v !== undefined) out[k] = v;
  }
  if (names.size) out.it = items;
  return out;
}

export class HistoryService {
  private fine: Sample[] = [];
  private coarse: Sample[] = [];
  private pending: Sample[] = [];
  private timer: NodeJS.Timeout | null = null;
  private ticks = 0;
  private readonly now: () => number;

  constructor(private readonly opts: HistoryOptions) {
    this.now = opts.now ?? Date.now;
  }

  async load(): Promise<void> {
    try {
      const d = JSON.parse(await readFile(this.opts.file, 'utf8')) as { fine?: Sample[]; coarse?: Sample[]; pending?: Sample[] };
      this.fine = Array.isArray(d.fine) ? d.fine.slice(-FINE_MAX) : [];
      this.coarse = Array.isArray(d.coarse) ? d.coarse.slice(-COARSE_MAX) : [];
      this.pending = Array.isArray(d.pending) ? d.pending : [];
      // Les premières versions enregistraient les noms français des objets.
      for (const s of [...this.fine, ...this.coarse, ...this.pending]) if (s.it) s.it = Object.fromEntries(Object.entries(s.it).map(([n, v]) => [enName(n), v]));
    } catch {
      /* premier démarrage ou fichier illisible : on repart de zéro */
    }
  }

  async save(): Promise<void> {
    await mkdir(path.dirname(this.opts.file), { recursive: true });
    const tmp = `${this.opts.file}.tmp`;
    await writeFile(tmp, JSON.stringify({ version: 1, fine: this.fine, coarse: this.coarse, pending: this.pending }));
    await rename(tmp, this.opts.file);
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), this.opts.sampleMs ?? 60_000);
    this.timer.unref?.();
    void this.tick();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.save().catch(() => {});
  }

  /** Un relevé : exposé pour les tests. */
  async tick(): Promise<Sample> {
    const t = this.now();
    let state: ServerGameState | null = null;
    try {
      state = await this.opts.client.queryServerState(8_000);
    } catch {
      state = null;
    }
    this.opts.onGameState?.(state, t);

    const s: Sample = {
      t,
      on: state ? 1 : 0,
      pl: state?.numConnectedPlayers ?? 0,
      tick: state ? r1(state.averageTickRate) : 0,
      pz: state?.isGamePaused ? 1 : 0,
    };
    const frm = this.opts.frm;
    if (state && frm?.enabled) {
      const fresh = (at?: string) => at !== undefined && t - new Date(at).getTime() < 3 * 60_000;
      const power = frm.latestPower();
      if (power && fresh(power.at)) {
        s.prod = r1(power.data.reduce((a, c) => a + c.production, 0));
        s.cons = r1(power.data.reduce((a, c) => a + c.consumed, 0));
        s.cap = r1(power.data.reduce((a, c) => a + c.capacity, 0));
        const batts = power.data.filter((c) => c.battery);
        if (batts.length) s.batt = r1(batts.reduce((a, c) => a + c.battery!.percent, 0) / batts.length);
      }
      const machines = frm.latestMachines();
      if (machines && fresh(machines.at)) {
        s.mt = machines.data.length;
        s.mp = machines.data.filter((m) => m.isProducing).length;
      }
      const prod = frm.latestProduction();
      if (prod && fresh(prod.at) && prod.data.length) {
        s.it = {};
        for (const p of prod.data) if (p.currentProd > 0 || p.currentConsumed > 0 || p.maxProd > 0) s.it[p.name] = [r1(p.currentProd), r1(p.currentConsumed)];
      }
    }

    this.fine.push(s);
    if (this.fine.length > FINE_MAX) this.fine.splice(0, this.fine.length - FINE_MAX);
    this.pending.push(s);
    if (this.pending.length >= COARSE_EVERY) {
      this.coarse.push(averageSamples(this.pending));
      if (this.coarse.length > COARSE_MAX) this.coarse.splice(0, this.coarse.length - COARSE_MAX);
      this.pending = [];
    }
    this.ticks++;
    if (this.ticks % 5 === 0) await this.save().catch((err) => this.opts.log?.warn({ err: String(err) }, 'History not saved'));
    return s;
  }

  series(range: HistoryRange): { range: HistoryRange; stepSec: number; points: Sample[]; items: string[] } {
    const now = this.now();
    const points = range === '24h' ? this.fine.filter((s) => now - s.t <= 24 * 3_600_000) : [...this.coarse, ...(this.pending.length ? [averageSamples(this.pending)] : [])].filter((s) => now - s.t <= 7 * 24 * 3_600_000);
    const maxProd = new Map<string, number>();
    for (const p of points) for (const [k, [pr, co]] of Object.entries(p.it ?? {})) maxProd.set(k, Math.max(maxProd.get(k) ?? 0, pr, co));
    const items = [...maxProd.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
    return { range, stepSec: range === '24h' ? 60 : 600, points, items };
  }
}
