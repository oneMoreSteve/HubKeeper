import type { ResourcesView } from './resources.js';
import type { MachineView } from './types.js';

export interface ChainRecipe {
  key: string;
  label: string;
  machine: string;
  extraction: boolean;
  count: number;
  producing: number;
  efficiency: number;
  problems: number;
  level: number;
  inputs: { item: string; current: number; max: number }[];
  outputs: { item: string; current: number; max: number }[];
}
export interface ChainItem {
  name: string;
  produced: number;
  maxProduced: number;
  consumed: number;
  maxConsumed: number;
  net: number;
  status: 'ok' | 'short' | 'final' | 'raw';
  producers: string[];
  consumers: string[];
}
export interface ChainEdge {
  from: string;
  to: string;
  item: string;
  current: number;
  demand: number;
  short: boolean;
}
export interface ChainsView {
  recipes: ChainRecipe[];
  items: ChainItem[];
  edges: ChainEdge[];
  bottlenecks: { item: string; produced: number; demand: number; deficit: number; consumers: string[] }[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function buildChains(machines: MachineView[], extractors: ResourcesView['extractors']): ChainsView {
  const recipes = new Map<string, ChainRecipe & { effSum: number }>();
  const addFlow = (list: { item: string; current: number; max: number }[], item: string, cur: number, max: number) => {
    const f = list.find((x) => x.item === item);
    if (f) {
      f.current = r1(f.current + cur);
      f.max = r1(f.max + max);
    } else list.push({ item, current: r1(cur), max: r1(max) });
  };
  for (const m of machines) {
    if (!m.isConfigured || !m.recipe) continue;
    const key = `r:${m.recipe}`;
    const r = recipes.get(key) ?? { key, label: m.recipe, machine: m.name, extraction: false, count: 0, producing: 0, efficiency: 0, problems: 0, level: 0, inputs: [], outputs: [], effSum: 0 };
    r.count++;
    if (m.isProducing) r.producing++;
    if (m.problems.some((p) => p !== 'paused')) r.problems++;
    r.effSum += m.efficiency;
    for (const i of m.inputs) addFlow(r.inputs, i.name, i.consumedPerMin, i.maxPerMin);
    for (const o of m.outputs) addFlow(r.outputs, o.name, o.producedPerMin, o.maxPerMin);
    recipes.set(key, r);
  }
  for (const e of extractors) {
    if (!e.resource) continue;
    const key = `x:${e.resource}`;
    const r = recipes.get(key) ?? { key, label: e.resource, machine: e.name, extraction: true, count: 0, producing: 0, efficiency: 0, problems: 0, level: 0, inputs: [], outputs: [], effSum: 0 };
    r.count++;
    if (e.isProducing) r.producing++;
    else if (!e.isPaused) r.problems++;
    r.effSum += e.efficiency;
    addFlow(r.outputs, e.resource, e.current, e.max);
    recipes.set(key, r);
  }

  const items = new Map<string, ChainItem>();
  const item = (name: string) => {
    const it = items.get(name) ?? { name, produced: 0, maxProduced: 0, consumed: 0, maxConsumed: 0, net: 0, status: 'ok' as const, producers: [], consumers: [] };
    items.set(name, it);
    return it;
  };
  for (const r of recipes.values()) {
    r.efficiency = r1(r.effSum / Math.max(1, r.count));
    for (const o of r.outputs) {
      const it = item(o.item);
      it.produced = r1(it.produced + o.current);
      it.maxProduced = r1(it.maxProduced + o.max);
      it.producers.push(r.key);
    }
    for (const i of r.inputs) {
      const it = item(i.item);
      it.consumed = r1(it.consumed + i.current);
      it.maxConsumed = r1(it.maxConsumed + i.max);
      it.consumers.push(r.key);
    }
  }
  for (const it of items.values()) {
    it.net = r1(it.produced - it.consumed);
    if (it.producers.length === 0) it.status = 'raw';
    else if (it.consumers.length === 0) it.status = 'final';
    else if (it.maxConsumed - it.produced > 0.5) it.status = 'short';
  }

  // Niveau = longueur de la chaîne depuis l'extraction (cycles neutralisés).
  const level = new Map<string, number>();
  const visiting = new Set<string>();
  const levelOf = (key: string): number => {
    if (level.has(key)) return level.get(key)!;
    if (visiting.has(key)) return 0;
    visiting.add(key);
    const r = recipes.get(key)!;
    let lv = 0;
    if (!r.extraction) {
      lv = 1;
      for (const i of r.inputs) for (const p of items.get(i.item)?.producers ?? []) if (p !== key) lv = Math.max(lv, levelOf(p) + 1);
    }
    visiting.delete(key);
    level.set(key, lv);
    return lv;
  };
  for (const r of recipes.values()) r.level = levelOf(r.key);

  const edges: ChainEdge[] = [];
  for (const r of recipes.values()) {
    for (const i of r.inputs) {
      const it = items.get(i.item)!;
      for (const p of it.producers) {
        if (p === r.key) continue;
        edges.push({ from: p, to: r.key, item: i.item, current: r1(i.current / it.producers.length), demand: r1(i.max / it.producers.length), short: it.status === 'short' });
      }
    }
  }

  const bottlenecks = [...items.values()]
    .filter((it) => it.status === 'short')
    .map((it) => ({ item: it.name, produced: it.produced, demand: it.maxConsumed, deficit: r1(it.maxConsumed - it.produced), consumers: it.consumers.map((k) => recipes.get(k)!.label) }))
    .sort((a, b) => b.deficit - a.deficit);

  return {
    recipes: [...recipes.values()].map(({ effSum: _effSum, ...r }) => r).sort((a, b) => a.level - b.level || a.label.localeCompare(b.label)),
    items: [...items.values()].sort((a, b) => a.name.localeCompare(b.name)),
    edges,
    bottlenecks,
  };
}
