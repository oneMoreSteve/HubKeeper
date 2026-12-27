import type { LogisticsView } from './logistics.js';
import type { ResourcesView } from './resources.js';
import { locOf, type FrmElevator, type FrmHub, type FrmResourceNode } from './schemas.js';
import { purityOf } from './resources.js';
import type { StocksView } from './stocks.js';
import type { GeneratorView, MachineView, PlayerView } from './types.js';

export type MapKind = 'machine' | 'generator' | 'extractor' | 'storage' | 'train' | 'station' | 'vehicle' | 'drone' | 'player' | 'hub' | 'node';
export type MapState = 'ok' | 'warn' | 'bad' | 'idle' | 'info';

export interface MapPoint {
  id: string;
  k: MapKind;
  x: number;
  y: number;
  s: MapState;
  n: string;
  d?: string;
  /** Classe de la ressource (icône du jeu fournie par FRM sur le serveur). */
  c?: string;
  /** Pureté du gisement. */
  pu?: 'Pure' | 'Normal' | 'Impure';
  /** Problèmes en cours (machines : no_input, output_full… ; générateurs : no_fuel). */
  pr?: string[];
  /** Classe du bâtiment (lettre du repère sur la carte). */
  b?: string;
  /** Ce que produit le bâtiment (titre sur la carte). */
  p?: string;
  /** Cadence (%), pour les machines sous-alimentées. */
  e?: number;
  /** Réseau électrique. */
  g?: number;
  /** Fusible grillé sur ce réseau. */
  fz?: boolean;
  /** Ingrédients qui manquent. */
  q?: string[];
}

/** Bornes du monde de Satisfactory (cm), pour cadrer la carte. */
export const WORLD = { minX: -324_698, maxX: 425_302, minY: -375_000, maxY: 375_000 };

export function machineState(m: MachineView): MapState {
  if (!m.isConfigured || m.isPaused) return 'idle';
  if (m.problems.includes('no_power') || m.problems.includes('no_input')) return 'bad';
  if (m.problems.length) return 'warn'; // sous-alimentée ou sortie pleine
  return 'ok';
}

export function buildMapPoints(input: {
  machines: MachineView[];
  generators: GeneratorView[];
  players: PlayerView[];
  resources: ResourcesView | null;
  stocks: StocksView | null;
  logistics: LogisticsView | null;
  hub: FrmHub[];
  elevator: FrmElevator[];
  nodes: FrmResourceNode[];
}): MapPoint[] {
  const pts: MapPoint[] = [];
  const push = (p: Omit<MapPoint, 'x' | 'y'>, loc: { x: number; y: number } | null) => {
    if (loc) pts.push({ ...p, x: Math.round(loc.x), y: Math.round(loc.y) });
  };
  for (const m of input.machines) {
    const pr = m.isPaused ? [] : m.problems.filter((p) => p !== 'paused');
    const lack = m.inputs.filter((i) => i.amount < Math.max(1, i.need ?? 1)).map((i) => i.name);
    const low = lack.length ? lack : m.inputs.filter((i) => i.amount <= (i.need ?? 1) * 2).map((i) => i.name);
    push({ id: m.id, k: 'machine', s: machineState(m), n: m.name, d: `${m.recipe || 'sans recette'} · ${m.efficiency} %`, b: m.className, ...(m.product || m.recipe ? { p: m.product || m.recipe } : {}), ...(pr.length ? { pr, e: Math.round(m.efficiency) } : {}), ...(pr.includes('no_power') ? { g: m.circuitGroupId, ...(m.fuse ? { fz: true } : {}) } : {}), ...((pr.includes('no_input') || pr.includes('slow')) && low.length ? { q: low } : {}) }, m.location);
  }
  for (const g of input.generators) {
    const dry = g.fuelAmount <= 0 && g.type !== 'geothermal' && g.type !== 'other';
    push({ id: g.id, k: 'generator', s: dry ? 'bad' : g.producing > 0 ? 'ok' : 'idle', n: g.name, d: `${Math.round(g.producing)} / ${Math.round(g.capacity)} MW${dry ? ' · sans carburant' : ''}`, b: g.className, ...(g.fuelName ? { p: g.fuelName } : {}), ...(dry ? { pr: ['no_fuel'], g: g.circuitId } : {}) }, g.location);
  }
  for (const e of input.resources?.extractors ?? []) push({ id: e.id, k: 'extractor', s: e.isPaused ? 'idle' : e.problem === 'no_power' ? 'bad' : e.problem ? 'warn' : 'ok', n: e.name, d: `${e.resource}${e.purity ? ` (${e.purity.toLowerCase()})` : ''} · ${e.current}/${e.max} par min`, ...(e.resourceClass ? { c: e.resourceClass } : {}), ...(e.purity ? { pu: e.purity } : {}), b: e.className, p: e.resource, ...(e.problem ? { pr: [e.problem], e: Math.round(e.efficiency), ...(e.circuitGroupId !== undefined ? { g: e.circuitGroupId } : {}) } : {}) }, e.location);
  for (const c of input.stocks?.containers ?? []) push({ id: c.id, k: 'storage', s: c.fill >= 90 ? 'warn' : 'info', n: c.name, d: `${c.slotsUsed}/${c.slots} emplacements`, b: c.className, p: `${Math.round(c.fill)} % plein` }, c.location);
  const lg = input.logistics;
  for (const t of lg?.trains ?? []) {
    const crit = t.issue?.level === 'critical';
    push({ id: t.id, k: 'train', s: t.issue ? (crit ? 'bad' : 'warn') : 'info', n: t.name, d: t.issue ? t.issue.message : `${t.speed} km/h · vers ${t.nextStation}`, b: 'Build_Locomotive_C', ...(crit ? { pr: ['derailed'] } : {}) }, t.location);
  }
  for (const s of lg?.trainStations ?? []) push({ id: s.id, k: 'station', s: 'info', n: s.name, d: 'gare', b: 'Build_TrainStation_C' }, s.location);
  for (const s of lg?.truckStations ?? []) push({ id: s.id, k: 'station', s: 'info', n: s.name, d: 'station de véhicules', b: 'Build_TruckStation_C' }, s.location);
  for (const s of lg?.droneStations ?? []) push({ id: s.id, k: 'drone', s: s.issue ? 'warn' : 'info', n: s.name, d: s.issue ? s.issue.message : s.status, b: 'Build_DroneStation_C' }, s.location);
  // Drones en vol (les drones posés sont dans leur port).
  for (const d of lg?.drones ?? []) {
    const flying = /flying|travel/i.test(d.mode);
    if (flying) push({ id: d.id, k: 'drone', s: 'info', n: 'Drone', d: `${d.speed} km/h · vers ${d.destination || '?'}${d.home ? ` (port ${d.home})` : ''}`, b: 'BP_DroneTransport_C' }, d.location);
  }
  for (const v of lg?.vehicles ?? []) push({ id: v.id, k: 'vehicle', s: v.issue ? 'warn' : 'info', n: v.kind, d: v.issue?.message ?? (v.path || (v.driver ? `conduit par ${v.driver}` : 'garé')), ...(v.className ? { b: v.className } : {}) }, v.location);
  for (const p of input.players) if (p.online) push({ id: p.id, k: 'player', s: 'info', n: p.name, d: `${Math.round(p.hp)} PV` }, p.location);
  for (const h of input.hub) push({ id: h.ID || 'hub', k: 'hub', s: 'info', n: 'HUB', d: h.SchName ? `palier : ${h.SchName}` : undefined, b: 'Build_TradingPost_C' }, locOf(h));
  for (const e of input.elevator) push({ id: e.ID || 'elevator', k: 'hub', s: 'info', n: 'Ascenseur spatial', b: 'Build_SpaceElevator_C' }, locOf(e));
  for (const n of input.nodes) {
    if (n.Exploited) continue;
    const pur = purityOf(n.Purity);
    push({ id: n.ID, k: 'node', s: 'idle', n: n.Name, d: pur ? `gisement ${pur === 'Pure' ? 'pur' : pur === 'Normal' ? 'normal' : 'impur'} libre` : 'gisement libre', ...(n.ClassName ? { c: n.ClassName } : {}), ...(pur ? { pu: pur } : {}) }, locOf(n));
  }
  return pts;
}
