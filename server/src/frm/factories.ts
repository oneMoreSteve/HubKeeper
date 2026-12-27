import type { ResourcesView } from './resources.js';
import type { MachineView } from './types.js';

/**
 * Logistique entre usines : la partie est découpée en usines (bâtiments proches les uns des autres),
 * puis on fait le bilan de chacune à plein régime : ce qu'elle produit, ce qu'elle consomme, ce qu'elle a
 * en trop (à exporter) et ce qui lui manque (à importer). FRM ne dit pas ce qui circule sur les tapis :
 * les débits sont ceux des recettes, ce qui suffit pour repérer un manque.
 */

/** Deux bâtiments à moins de 120 m l'un de l'autre font partie de la même usine. */
export const LINK_CM = 12_000;

export interface ItemFlow {
  key: string;
  name: string;
  className?: string;
  produced: number;
  consumed: number;
  net: number;
}

export interface FactoryZone {
  id: string;
  name: string;
  custom: boolean;
  x: number;
  y: number;
  count: number;
  /** Types de bâtiments (« 6 × Fonderie »). */
  kinds: { name: string; count: number }[];
  spots: { name: string; x: number; y: number }[];
  /** Bilan à plein régime, par objet. */
  items: ItemFlow[];
  exports: ItemFlow[];
  imports: ItemFlow[];
  /** Ingrédients qui manquent vraiment en ce moment (machines arrêtées faute de cet ingrédient). */
  starving: { key: string; name: string; machines: number }[];
}

export interface FactoryName {
  x: number;
  y: number;
  name: string;
}

type Building = { id: string; name: string; x: number; y: number; m?: MachineView; e?: ResourcesView['extractors'][number] };

const round = (n: number) => Math.round(n * 10) / 10;
const keyOf = (i: { name: string; className?: string | null }) => i.className || i.name;

/** Regroupe par proximité (lien simple sous LINK_CM), sur une grille pour rester rapide. */
export function clusterBuildings<T extends { x: number; y: number }>(items: T[], link = LINK_CM): T[][] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const cell = (v: number) => Math.floor(v / link);
  const grid = new Map<string, number[]>();
  items.forEach((it, i) => {
    const k = `${cell(it.x)}|${cell(it.y)}`;
    grid.set(k, [...(grid.get(k) ?? []), i]);
  });
  items.forEach((it, i) => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const j of grid.get(`${cell(it.x) + dx}|${cell(it.y) + dy}`) ?? []) {
          if (j <= i) continue;
          if (Math.hypot(items[j]!.x - it.x, items[j]!.y - it.y) <= link) parent[find(i)] = find(j);
        }
  });
  const groups = new Map<number, T[]>();
  items.forEach((it, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), it]));
  return [...groups.values()];
}

export function buildFactories(input: { machines: MachineView[]; extractors: ResourcesView['extractors']; names?: FactoryName[] }): { zones: FactoryZone[]; global: ItemFlow[] } {
  const buildings: Building[] = [];
  for (const m of input.machines) if (m.location && m.isConfigured) buildings.push({ id: m.id, name: m.name, x: m.location.x, y: m.location.y, m });
  for (const e of input.extractors) if (e.location) buildings.push({ id: e.id, name: e.name, x: e.location.x, y: e.location.y, e });

  const global = new Map<string, ItemFlow>();
  const add = (map: Map<string, ItemFlow>, i: { name: string; className?: string | null }, produced: number, consumed: number) => {
    const k = keyOf(i);
    const f = map.get(k) ?? { key: k, name: i.name, ...(i.className ? { className: i.className } : {}), produced: 0, consumed: 0, net: 0 };
    f.produced += produced;
    f.consumed += consumed;
    map.set(k, f);
  };

  const zones: FactoryZone[] = clusterBuildings(buildings)
    .map((group) => {
      const flows = new Map<string, ItemFlow>();
      const made = new Set<string>(); // objets fabriqués par des machines (pas seulement extraits)
      const starving = new Map<string, { key: string; name: string; machines: number }>();
      for (const b of group) {
        if (b.m && !b.m.isPaused) {
          for (const o of b.m.outputs) {
            add(flows, o, o.maxPerMin, 0);
            made.add(keyOf(o));
          }
          for (const i of b.m.inputs) add(flows, i, 0, i.maxPerMin);
          if (b.m.problems.includes('no_input'))
            for (const i of b.m.inputs.filter((x) => x.amount < Math.max(1, x.need ?? 1))) {
              const k = keyOf(i);
              const s = starving.get(k) ?? { key: k, name: i.name, machines: 0 };
              s.machines++;
              starving.set(k, s);
            }
        }
        if (b.e && !b.e.isPaused && b.e.resource) add(flows, { name: b.e.resource, className: b.e.resourceClass ?? undefined }, b.e.max, 0);
      }
      const items = [...flows.values()].map((f) => ({ ...f, produced: round(f.produced), consumed: round(f.consumed), net: round(f.produced - f.consumed) }));
      for (const f of items) add(global, f, f.produced, f.consumed);
      const kinds = new Map<string, number>();
      for (const b of group) kinds.set(b.name, (kinds.get(b.name) ?? 0) + 1);
      const x = group.reduce((n, b) => n + b.x, 0) / group.length;
      const y = group.reduce((n, b) => n + b.y, 0) / group.length;
      return {
        id: [...group].sort((a, b) => a.id.localeCompare(b.id))[0]!.id,
        name: '',
        custom: false,
        x: Math.round(x),
        y: Math.round(y),
        count: group.length,
        kinds: [...kinds.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
        spots: group.slice(0, 40).map((b) => ({ name: b.name, x: Math.round(b.x), y: Math.round(b.y) })),
        items: items.sort((a, b) => Math.abs(b.net) - Math.abs(a.net)),
        exports: items.filter((f) => f.net > 0.05).sort((a, b) => b.net - a.net),
        imports: items.filter((f) => f.net < -0.05).sort((a, b) => a.net - b.net),
        starving: [...starving.values()],
        made: [...made],
      };
    })
    .sort((a, b) => b.count - a.count);

  // Noms : donné par l'admin (repère le plus proche à moins de 250 m), sinon d'après ce que l'usine produit le plus.
  const taken = new Set<number>();
  for (const z of zones) {
    const named = (input.names ?? [])
      .map((n, i) => ({ n, i, d: Math.hypot(n.x - z.x, n.y - z.y) }))
      .filter((c) => c.d < 25_000 && !taken.has(c.i))
      .sort((a, b) => a.d - b.d)[0];
    if (named) {
      taken.add(named.i);
      z.name = named.n.name;
      z.custom = true;
      continue;
    }
    // Nom d'après ce que l'usine fabrique (pas ce qu'elle extrait), de préférence ce qu'elle a en trop.
    const made = new Set((z as FactoryZone & { made?: string[] }).made ?? []);
    const main = z.exports.find((f) => made.has(f.key)) ?? [...z.items].filter((f) => made.has(f.key)).sort((a, b) => b.produced - a.produced)[0] ?? z.exports[0] ?? z.items[0];
    z.name = main ? `Usine ${main.name.toLowerCase()}` : `Usine ${z.kinds[0]?.name.toLowerCase() ?? ''}`.trim();
  }
  for (const z of zones) delete (z as FactoryZone & { made?: string[] }).made;
  // Deux usines au même nom automatique : on les numérote.
  const seen = new Map<string, number>();
  for (const z of zones) {
    if (z.custom) continue;
    const n = (seen.get(z.name) ?? 0) + 1;
    seen.set(z.name, n);
    if (n > 1) z.name = `${z.name} ${n}`;
  }

  const g = [...global.values()].map((f) => ({ ...f, produced: round(f.produced), consumed: round(f.consumed), net: round(f.produced - f.consumed) }));
  return { zones, global: g.sort((a, b) => a.net - b.net) };
}

/** Goulots : un manque réel dans une usine, et d'où il pourrait venir. */
export interface Bottleneck {
  zone: FactoryZone;
  item: { key: string; name: string; machines: number };
  /** Ce qu'il faudrait importer à plein régime (par minute). */
  need: number;
  /** Usines qui en ont en trop. */
  sources: { name: string; surplus: number }[];
  /** Bilan de toute la partie pour cet objet. */
  globalNet: number;
}

export function findBottlenecks(zones: FactoryZone[], global: ItemFlow[]): Bottleneck[] {
  const out: Bottleneck[] = [];
  for (const z of zones)
    for (const s of z.starving) {
      const imp = z.imports.find((f) => f.key === s.key);
      const sources = zones.filter((o) => o !== z).flatMap((o) => o.exports.filter((f) => f.key === s.key).map((f) => ({ name: o.name, surplus: f.net })));
      out.push({ zone: z, item: s, need: imp ? -imp.net : 0, sources: sources.sort((a, b) => b.surplus - a.surplus), globalNet: global.find((f) => f.key === s.key)?.net ?? 0 });
    }
  return out;
}
