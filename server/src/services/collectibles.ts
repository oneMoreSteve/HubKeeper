import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { PlayerView } from '../frm/types.js';

/**
 * Objets à collecter : limaces d'énergie, Somersloops, sphères de Mercer et modules de largage.
 *
 * Le serveur dédié ne charge ces objets qu'autour des joueurs : FRM n'en voit donc qu'une partie à la fois.
 * Ce service tient un catalogue « appris » : chaque objet vu une fois est mémorisé (STATE_DIR/collectibles.json),
 * puis marqué ramassé quand il disparaît alors qu'un joueur est tout près (ou, pour un module, quand il est pillé).
 * Les joueurs peuvent aussi cocher ou décocher « ramassé » à la main.
 */

export type CollectibleKind = 'slug1' | 'slug2' | 'slug3' | 'somersloop' | 'mercer' | 'pod';

export interface PodInfo {
  opened: boolean;
  item?: { name: string; className: string; amount: number };
  power?: number;
}

export interface Collectible {
  id: string;
  kind: CollectibleKind;
  x: number;
  y: number;
  z: number;
  firstSeen: number;
  lastSeen: number;
  collected?: { at: number; by: 'auto' | 'manual'; user?: string };
  pod?: PodInfo;
}

const num = z.coerce.number().catch(0);
const str = z.coerce.string().catch('');
const loc = z.object({ x: num.default(0), y: num.default(0), z: num.default(0) }).partial().passthrough();

export const collectibleSchema = z.object({ ID: str.default(''), Name: str.default(''), ClassName: str.default(''), location: loc.optional() }).passthrough();
export const dropPodSchema = z
  .object({
    ID: str.default(''),
    location: loc.optional(),
    Opened: z.coerce.boolean().catch(false).default(false),
    Looted: z.coerce.boolean().catch(false).default(false),
    CostType: str.default(''),
    RequiredItem: z.object({ Name: str.default(''), ClassName: str.default(''), Amount: num.default(0) }).passthrough().optional().catch(undefined),
    RequiredPower: num.default(0),
  })
  .passthrough();
export type FrmCollectible = z.infer<typeof collectibleSchema>;
export type FrmDropPod = z.infer<typeof dropPodSchema>;

/** Classe FRM → type d'objet. */
export function kindOf(className: string, name = ''): CollectibleKind | null {
  const c = className.toLowerCase();
  if (c.includes('crystal_mk3')) return 'slug3';
  if (c.includes('crystal_mk2')) return 'slug2';
  if (c.includes('crystal')) return 'slug1';
  if (c.includes('wat1')) return 'somersloop';
  if (c.includes('wat2')) return 'mercer';
  const n = name.toLowerCase();
  if (n.includes('somersloop')) return 'somersloop';
  if (n.includes('mercer')) return 'mercer';
  return null;
}

export const KIND_LABEL: Record<CollectibleKind, string> = {
  slug1: 'Limace bleue',
  slug2: 'Limace jaune',
  slug3: 'Limace violette',
  somersloop: 'Somersloop',
  mercer: 'Sphère de Mercer',
  pod: 'Module de largage',
};
/** Icône FRM de chaque type (www/map/classnamed, ou normal/markers pour le module de largage). */
export const KIND_ICON: Partial<Record<CollectibleKind, string>> = {
  slug1: 'BP_Crystal_C',
  slug2: 'BP_Crystal_mk2_C',
  slug3: 'BP_Crystal_mk3_C',
  somersloop: 'BP_WAT1_C',
  mercer: 'BP_WAT2_C',
  pod: 'drop_pod',
};

/** Distance (cm) sous laquelle un joueur « voit » forcément l'objet : s'il a disparu, il a été ramassé. */
export const PICKUP_RADIUS = 6_000;

export interface Observation {
  slugs?: FrmCollectible[] | null;
  artifacts?: FrmCollectible[] | null;
  pods?: FrmDropPod[] | null;
  players: PlayerView[];
  now?: number;
}

export class CollectiblesStore {
  private items = new Map<string, Collectible>();
  private writing: Promise<void> = Promise.resolve();
  private seq = 0;

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as { items?: Collectible[] };
      for (const c of raw.items ?? []) if (c && typeof c.id === 'string') this.items.set(c.id, c);
    } catch {
      /* premier démarrage */
    }
  }

  list(): Collectible[] {
    return [...this.items.values()];
  }

  get(id: string): Collectible | undefined {
    return this.items.get(id);
  }

  /** Intègre un relevé FRM. Renvoie true si le catalogue a changé. */
  observe(o: Observation): boolean {
    const now = o.now ?? Date.now();
    let changed = false;
    const seen = new Set<string>();
    const upsert = (id: string, kind: CollectibleKind, l: { x?: number; y?: number; z?: number } | undefined, pod?: PodInfo, looted = false) => {
      const x = Number(l?.x ?? 0);
      const y = Number(l?.y ?? 0);
      if (!id || (x === 0 && y === 0)) return;
      seen.add(id);
      const cur = this.items.get(id);
      if (!cur) {
        this.items.set(id, { id, kind, x: Math.round(x), y: Math.round(y), z: Math.round(Number(l?.z ?? 0)), firstSeen: now, lastSeen: now, ...(pod ? { pod } : {}), ...(looted ? { collected: { at: now, by: 'auto' as const } } : {}) });
        changed = true;
        return;
      }
      cur.lastSeen = now;
      if (pod && JSON.stringify(pod) !== JSON.stringify(cur.pod)) {
        cur.pod = pod;
        changed = true;
      }
      if (looted && !cur.collected) {
        cur.collected = { at: now, by: 'auto' };
        changed = true;
      }
    };
    for (const s of o.slugs ?? []) {
      const k = kindOf(s.ClassName, s.Name);
      if (k) upsert(s.ID, k, s.location);
    }
    for (const a of o.artifacts ?? []) {
      const k = kindOf(a.ClassName, a.Name);
      if (k) upsert(a.ID, k, a.location);
    }
    for (const p of o.pods ?? []) {
      const it = p.RequiredItem && p.RequiredItem.ClassName && p.RequiredItem.Amount > 0 ? { name: p.RequiredItem.Name, className: p.RequiredItem.ClassName, amount: p.RequiredItem.Amount } : undefined;
      upsert(p.ID, 'pod', p.location, { opened: p.Opened, ...(it ? { item: it } : {}), ...(p.RequiredPower > 0 ? { power: p.RequiredPower } : {}) }, p.Looted);
    }
    // Disparu alors qu'un joueur en ligne est tout près : ramassé. Seulement pour les listes effectivement lues.
    const near = o.players.filter((p) => p.online && p.location).map((p) => p.location!);
    if (near.length) {
      const read = new Set<CollectibleKind>();
      if (o.slugs) read.add('slug1').add('slug2').add('slug3');
      if (o.artifacts) read.add('somersloop').add('mercer');
      for (const c of this.items.values()) {
        if (c.collected || c.kind === 'pod' || !read.has(c.kind) || seen.has(c.id)) continue;
        if (near.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < PICKUP_RADIUS)) {
          c.collected = { at: now, by: 'auto' };
          changed = true;
        }
      }
    }
    if (changed) void this.save();
    return changed;
  }

  /** Coche ou décoche « ramassé » à la main. */
  setCollected(id: string, collected: boolean, user: string): Collectible | null {
    const c = this.items.get(id);
    if (!c) return null;
    if (collected) c.collected = { at: Date.now(), by: 'manual', user };
    else delete c.collected;
    void this.save();
    return c;
  }

  save(): Promise<void> {
    this.writing = this.writing
      .then(async () => {
        await mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.${process.pid}.${++this.seq}.tmp`;
        await writeFile(tmp, JSON.stringify({ items: this.list() }), 'utf8');
        await rename(tmp, this.file);
      })
      .catch(() => {});
    return this.writing;
  }
}

/** Quantités disponibles par classe d'objet (stockage + dépôt), pour dire si un module s'ouvre tout de suite. */
export interface PodVerdict {
  have: number;
  ready: boolean;
}
export function podVerdict(pod: PodInfo | undefined, stock: Map<string, number>): PodVerdict | null {
  if (!pod?.item) return null;
  const have = stock.get(pod.item.className) ?? 0;
  return { have, ready: have >= pod.item.amount };
}
