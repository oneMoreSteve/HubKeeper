import type { MapPoint } from '../api/types';
import { COLON, tx } from '../i18n';

/** Types de défaut montrés sur la carte, du plus au moins grave. */
export type Fault = 'no_power' | 'no_fuel' | 'no_input' | 'derailed' | 'slow' | 'output_full';
const ORDER: Fault[] = ['derailed', 'no_power', 'no_fuel', 'no_input', 'slow', 'output_full'];
/** Arrêts complets : clignotent sur la carte et vont dans la cloche. Les autres restent sur la carte. */
export const STOPS: ReadonlySet<Fault> = new Set<Fault>(['derailed', 'no_power', 'no_fuel', 'no_input']);
export const FAULT_COLOR: Record<Fault, string> = { no_power: '#ef4444', no_fuel: '#ef4444', no_input: '#ef4444', derailed: '#ef4444', slow: '#fb923c', output_full: '#3b82f6' };
export const FAULT_LABEL: Record<Fault, string> = { no_power: tx('no power'), no_fuel: tx('no fuel'), no_input: tx('stopped, no ingredients'), derailed: tx('derailed'), slow: tx('underfed'), output_full: tx('output full') };

const rank = (f: Fault) => ORDER.indexOf(f);
export function faultOf(p: Pick<MapPoint, 'pr'>): Fault | null {
  return ORDER.find((f) => p.pr?.includes(f)) ?? null;
}
/** Défaut le plus grave d'un groupe de bâtiments. */
export function worstFault(list: Pick<MapPoint, 'pr'>[]): Fault | null {
  let best: Fault | null = null;
  for (const p of list) {
    const f = faultOf(p);
    if (f && (!best || rank(f) < rank(best))) best = f;
  }
  return best;
}

export interface FaultGroup {
  key: string;
  level: 'warning' | 'critical';
  title: string;
  detail: string;
  spots: { x: number; y: number; id: string }[];
}

/** Défaut d'où vient une ligne de la cloche, d'après sa clé. */
const KIND_OF: Record<string, Fault> = { power: 'no_power', fuel: 'no_fuel', input: 'no_input', derailed: 'derailed', slow: 'slow', output_full: 'output_full' };
export const faultOfKey = (key: string): Fault => KIND_OF[key.split(':')[0]!]!;

const countNames = (list: MapPoint[]) => {
  const n = new Map<string, number>();
  for (const p of list) n.set(p.n, (n.get(p.n) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([name, c]) => (c > 1 ? `${c} × ${name}` : name)).join(', ');
};

/**
 * Arrêts complets regroupés par cause, pas par machine : un réseau coupé = une ligne, un ingrédient manquant = une ligne.
 * Un générateur à sec est la cause de la coupure de son réseau : il est cité dans cette ligne.
 */
export function faultGroups(all: MapPoint[], kinds: ReadonlySet<string> = STOPS): FaultGroup[] {
  const points = all.filter((p) => kinds.has(faultOf(p) ?? ''));
  const groups = new Map<string, MapPoint[]>();
  const add = (k: string, p: MapPoint) => groups.set(k, [...(groups.get(k) ?? []), p]);
  const cut = new Set(points.filter((p) => faultOf(p) === 'no_power').map((p) => p.g));
  for (const p of points) {
    const f = faultOf(p);
    if (!f) continue;
    if (f === 'no_power') add(`power:${p.g ?? -1}`, p);
    else if (f === 'no_fuel') add(p.g !== undefined && p.g >= 0 && cut.has(p.g) ? `power:${p.g}` : 'fuel', p);
    else if (f === 'no_input') add(`input:${p.q?.[0] ?? '?'}`, p);
    else if (f === 'derailed') add(`derailed:${p.id}`, p);
    else add(f, p);
  }
  return [...groups].map(([key, list]) => {
    const spots = list.map((p) => ({ x: p.x, y: p.y, id: `${p.k}:${p.id}` }));
    const [kind, arg] = [key.slice(0, key.indexOf(':') < 0 ? undefined : key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (kind === 'power') {
      const dry = list.filter((p) => faultOf(p) === 'no_fuel');
      const off = list.filter((p) => faultOf(p) === 'no_power');
      const cause = list.some((p) => p.fz) ? tx('Fuse blown. ') : dry.length ? tx('{0} out of fuel. ', countNames(dry)) : '';
      return { key, level: 'critical', title: arg === '-1' ? tx('Machines not connected to power') : tx('Grid {0} without power', arg), detail: `${cause}${off.length > 1 ? tx('{0} machines stopped', off.length) : tx('1 machine stopped')}${COLON}${countNames(off)}`, spots };
    }
    if (kind === 'fuel') return { key, level: 'warning', title: tx('{0} out of fuel', list.length > 1 ? tx('{0} generators', list.length) : tx('Generator')), detail: countNames(list), spots };
    if (kind === 'slow') return { key, level: 'warning', title: `${list.length > 1 ? tx('{0} underfed machines', list.length) : tx('Underfed machine')}`, detail: countNames(list), spots };
    if (kind === 'output_full') return { key, level: 'warning', title: `${list.length > 1 ? tx('{0} full outputs', list.length) : tx('Output full')}`, detail: countNames(list), spots };
    if (kind === 'input') return { key, level: 'warning', title: arg === '?' ? tx('Stopped: missing ingredient') : tx('Stopped: out of {0}', arg), detail: countNames(list), spots };
    return { key, level: 'critical', title: tx('{0}: train derailed or collision imminent', list[0]!.n), detail: '', spots };
  });
}

/** Défauts signalés sans attendre : ils n'ont rien de passager. */
const IMMEDIATE: ReadonlySet<Fault> = new Set<Fault>(['no_power', 'no_fuel', 'derailed']);

/**
 * Écarte de la cloche les défauts trop récents. `seen` retient depuis quand chacun dure ; au premier
 * relevé l'existant est tenu pour ancien. Le serveur attend déjà une minute avant de déclarer un arrêt.
 */
export function ripeFaults(points: MapPoint[], seen: Map<string, number>, now: number, delayMin: number, first: boolean): MapPoint[] {
  const live = new Set<string>();
  const out = points.filter((p) => {
    const f = faultOf(p);
    if (!f) return false;
    const id = `${p.k}:${p.id}:${f}`;
    live.add(id);
    if (!seen.has(id)) seen.set(id, first ? 0 : now);
    return IMMEDIATE.has(f) || now - seen.get(id)! >= (delayMin - 1) * 60_000;
  });
  for (const id of seen.keys()) if (!live.has(id)) seen.delete(id);
  return out;
}
