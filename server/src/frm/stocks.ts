import { locOf, type FrmCloudItem, type FrmStorage } from './schemas.js';

export interface StocksView {
  items: { name: string; className: string; containers: number; depot: number; total: number; where: { id: string; name: string; amount: number }[] }[];
  containers: { id: string; name: string; className: string; slots: number; slotsUsed: number; fill: number; items: { name: string; amount: number }[]; location: { x: number; y: number } | null }[];
  depot: { name: string; className: string; amount: number; limit: number | null; fill: number | null }[];
  summary: { containers: number; nearlyFull: number; empty: number };
}

export function buildStocks(storage: FrmStorage[], depot: FrmCloudItem[]): StocksView {
  const key = (i: { ClassName: string; Name: string }) => i.ClassName || i.Name;
  const items = new Map<string, StocksView['items'][number]>();
  const containers: StocksView['containers'] = storage.map((c) => {
    const merged = new Map<string, { name: string; amount: number }>();
    for (const i of c.Inventory) {
      if (i.Amount <= 0) continue;
      const k = key(i);
      merged.set(k, { name: i.Name, amount: (merged.get(k)?.amount ?? 0) + i.Amount });
      const it = items.get(k) ?? { name: i.Name, className: i.ClassName, containers: 0, depot: 0, total: 0, where: [] };
      it.containers += i.Amount;
      it.total += i.Amount;
      const w = it.where.find((x) => x.id === c.ID);
      if (w) w.amount += i.Amount;
      else it.where.push({ id: c.ID, name: c.Name, amount: i.Amount });
      items.set(k, it);
    }
    const fill = c.Slots > 0 ? Math.round((c.SlotsUsed / c.Slots) * 100) : 0;
    return { id: c.ID, name: c.Name, className: c.ClassName, slots: c.Slots, slotsUsed: c.SlotsUsed, fill, items: [...merged.values()].sort((a, b) => b.amount - a.amount), location: locOf(c) };
  });
  const dep = depot.map((d) => {
    const k = key(d);
    const it = items.get(k) ?? { name: d.Name, className: d.ClassName, containers: 0, depot: 0, total: 0, where: [] };
    it.depot += d.Amount;
    it.total += d.Amount;
    items.set(k, it);
    const limit = d.Limit && d.Limit > 0 ? d.Limit : null;
    return { name: d.Name, className: d.ClassName, amount: d.Amount, limit, fill: limit ? Math.min(100, Math.round((d.Amount / limit) * 100)) : null };
  });
  for (const it of items.values()) it.where.sort((a, b) => b.amount - a.amount);
  return {
    items: [...items.values()].filter((i) => i.total > 0).sort((a, b) => b.total - a.total),
    containers: containers.sort((a, b) => b.fill - a.fill || a.name.localeCompare(b.name)),
    depot: dep.sort((a, b) => (b.fill ?? 0) - (a.fill ?? 0) || b.amount - a.amount),
    summary: { containers: containers.length, nearlyFull: containers.filter((c) => c.fill >= 90).length, empty: containers.filter((c) => c.slotsUsed === 0).length },
  };
}
