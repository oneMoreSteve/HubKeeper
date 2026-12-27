import { hasNoPower } from './faults.js';
import { locOf, type FrmExtractor, type FrmResourceNode } from './schemas.js';

export type Purity = 'Impure' | 'Normal' | 'Pure';

export interface ResourcesView {
  byResource: {
    name: string;
    extractors: number;
    producing: number;
    current: number;
    max: number;
    nodes: { total: number; exploited: number; free: Record<Purity, number> };
  }[];
  extractors: {
    id: string;
    name: string;
    className: string;
    resource: string;
    /** Classe de la ressource extraite (Desc_OreIron_C…), d'après le gisement le plus proche. */
    resourceClass?: string | null;
    current: number;
    max: number;
    efficiency: number;
    speed: number;
    isProducing: boolean;
    isPaused: boolean;
    /** Sans courant, ou sortie bouchée (une foreuse alimentée ne s'arrête que pour ça). */
    problem?: 'no_power' | 'output_full' | null;
    circuitGroupId?: number;
    purity: Purity | null;
    location: { x: number; y: number } | null;
  }[];
}

const PURITY_FROM: Record<string, Purity> = { impure: 'Impure', inpure: 'Impure', rp_inpure: 'Impure', normal: 'Normal', rp_normal: 'Normal', pure: 'Pure', rp_pure: 'Pure' };
export const purityOf = (s: string): Purity | null => PURITY_FROM[s.trim().toLowerCase()] ?? null;

/** Distance max (cm) entre une foreuse et son nœud : 20 m. */
const MATCH_RADIUS = 2000;

export function buildResources(extractors: FrmExtractor[], nodes: FrmResourceNode[]): ResourcesView {
  const nodeList = nodes.map((n) => ({ n, loc: locOf(n), purity: purityOf(n.Purity) }));
  const ex = extractors.map((e) => {
    const loc = locOf(e);
    const resource = e.Recipe || e.production[0]?.Name || '';
    let purity: Purity | null = null;
    let resourceClass: string | null = null;
    if (loc) {
      let best = MATCH_RADIUS;
      for (const c of nodeList) {
        if (!c.loc || (c.n.Name && resource && c.n.Name !== resource)) continue;
        const d = Math.hypot(c.loc.x - loc.x, c.loc.y - loc.y);
        if (d < best) {
          best = d;
          purity = c.purity;
          resourceClass = c.n.ClassName || null;
        }
      }
    }
    const p = e.production[0];
    return {
      id: e.ID,
      name: e.Name,
      className: e.ClassName,
      resource,
      resourceClass,
      current: Math.round((p?.CurrentProd ?? 0) * 10) / 10,
      max: Math.round((p?.MaxProd ?? 0) * 10) / 10,
      efficiency: Math.round((p?.ProdPercent ?? 0) * 10) / 10,
      speed: e.ManuSpeed,
      isProducing: e.IsProducing,
      isPaused: e.IsPaused,
      problem: e.IsPaused ? null : hasNoPower(e) ? ('no_power' as const) : !e.IsProducing || (p && p.ProdPercent < 90) ? ('output_full' as const) : null,
      circuitGroupId: Number((e.PowerInfo as { CircuitGroupID?: unknown } | undefined)?.CircuitGroupID ?? -1),
      purity,
      location: loc,
    };
  });

  const groups = new Map<string, ResourcesView['byResource'][number]>();
  const get = (name: string) => {
    const g = groups.get(name) ?? { name, extractors: 0, producing: 0, current: 0, max: 0, nodes: { total: 0, exploited: 0, free: { Impure: 0, Normal: 0, Pure: 0 } } };
    groups.set(name, g);
    return g;
  };
  for (const e of ex) {
    const g = get(e.resource || 'Unknown');
    g.extractors++;
    if (e.isProducing) g.producing++;
    g.current = Math.round((g.current + e.current) * 10) / 10;
    g.max = Math.round((g.max + e.max) * 10) / 10;
  }
  for (const { n, purity } of nodeList) {
    if (!n.Name) continue;
    const g = get(n.Name);
    g.nodes.total++;
    if (n.Exploited) g.nodes.exploited++;
    else if (purity) g.nodes.free[purity]++;
  }
  return {
    byResource: [...groups.values()].sort((a, b) => b.max - a.max || b.nodes.total - a.nodes.total || a.name.localeCompare(b.name)),
    extractors: ex.sort((a, b) => a.resource.localeCompare(b.resource) || Number(a.isProducing) - Number(b.isProducing)),
  };
}
