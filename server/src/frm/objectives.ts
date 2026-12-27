import type { FrmCloudItem, FrmElevator, FrmHub, FrmSchematic } from './schemas.js';

export interface CostLine {
  name: string;
  className: string;
  total: number;
  remaining: number;
  delivered: number;
  depot: number;
  containers: number;
  /** Assez en stock (dépôt + conteneurs) pour finir de livrer. */
  ready: boolean;
}

export interface ObjectivesView {
  hub: { name: string; tier: number; type: string; lines: CostLine[]; shipDocked: boolean; shipReturn: string } | null;
  elevator: { lines: CostLine[]; fullyUpgraded: boolean; upgradeReady: boolean } | null;
  tiers: { tier: number; total: number; purchased: number }[];
  counts: { milestones: [number, number]; mam: [number, number]; alternates: [number, number] };
  next: { name: string; tier: number; lines: CostLine[] }[];
}

type Stock = { Name: string; ClassName: string; Amount: number; MaxAmount?: number };

export function buildObjectives(input: {
  hub: FrmHub[];
  schematics: FrmSchematic[];
  elevator: FrmElevator[];
  depot: FrmCloudItem[];
  world: Stock[];
}): ObjectivesView {
  const key = (s: { ClassName: string; Name: string }) => s.ClassName || s.Name;
  const sum = (list: Stock[]) => {
    const m = new Map<string, number>();
    for (const i of list) m.set(key(i), (m.get(key(i)) ?? 0) + i.Amount);
    return m;
  };
  const depot = sum(input.depot);
  const world = sum(input.world);
  const line = (c: { Name: string; ClassName: string; Amount: number; TotalCost: number; RemainingCost: number }): CostLine => {
    const total = c.TotalCost || c.Amount;
    const remaining = c.TotalCost ? c.RemainingCost : c.Amount;
    const d = depot.get(key(c)) ?? 0;
    const w = world.get(key(c)) ?? 0;
    return { name: c.Name, className: c.ClassName, total, remaining, delivered: Math.max(0, total - remaining), depot: d, containers: w, ready: d + w >= remaining };
  };

  const h = input.hub[0];
  let hub: ObjectivesView['hub'] = null;
  if (h?.HasActiveMilestone && h.ActiveMilestone) {
    const am = h.ActiveMilestone;
    const fromList = input.schematics.find((s) => (s.ID && s.ID === am.ID) || (s.ClassName && s.ClassName === am.ClassName));
    const cost = am.Cost.length ? am.Cost : fromList?.Cost ?? [];
    hub = { name: am.Name || fromList?.Name || h.SchName, tier: am.TechTier || fromList?.TechTier || 0, type: am.Type || 'Milestone', lines: cost.map(line), shipDocked: h.ShipDock, shipReturn: h.ShipReturn };
  }

  const e = input.elevator[0];
  const elevator = e ? { lines: e.CurrentPhase.map(line), fullyUpgraded: e.FullyUpgraded, upgradeReady: e.UpgradeReady } : null;

  const milestones = input.schematics.filter((s) => s.Type === 'Milestone');
  const tierMap = new Map<number, { total: number; purchased: number }>();
  for (const m of milestones) {
    const t = tierMap.get(m.TechTier) ?? { total: 0, purchased: 0 };
    t.total++;
    if (m.Purchased) t.purchased++;
    tierMap.set(m.TechTier, t);
  }
  const count = (type: string): [number, number] => {
    const l = input.schematics.filter((s) => s.Type === type);
    return [l.filter((s) => s.Purchased).length, l.length];
  };
  const activeId = hub ? h?.ActiveMilestone?.ID : undefined;
  const next = milestones
    .filter((m) => !m.Purchased && !m.Locked && !m.DepLocked && m.ID !== activeId)
    .sort((a, b) => a.TechTier - b.TechTier || a.Name.localeCompare(b.Name))
    .slice(0, 6)
    .map((m) => ({ name: m.Name, tier: m.TechTier, lines: m.Cost.map(line) }));

  return {
    hub,
    elevator,
    tiers: [...tierMap.entries()].sort((a, b) => a[0] - b[0]).map(([tier, v]) => ({ tier, ...v })),
    counts: { milestones: count('Milestone'), mam: count('M.A.M.'), alternates: count('Alternate') },
    next,
  };
}
