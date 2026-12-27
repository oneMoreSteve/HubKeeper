import { z } from 'zod';

/**
 * Plan au sol : emprise réelle des bâtiments et tracé des convoyeurs, câbles, tuyaux et rails.
 *
 * FRM donne la boîte de chaque bâtiment SANS sa rotation (vérifié sur une vraie partie : les raccords des
 * convoyeurs tombent sur les entrées et sorties seulement en appliquant « rotation - 90° » autour de la position).
 * Pour un convoyeur, location0 est l'entrée et location1 la sortie : le tracé suit le sens de circulation.
 */
const num = z.coerce.number().catch(0);
const str = z.coerce.string().catch('');
const pt = z.object({ x: num, y: num, z: num.default(0) }).passthrough();
const loc = pt.extend({ rotation: num.default(0) });

export const planSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    ClassName: str.default(''),
    Recipe: str.optional(),
    location: loc.optional().catch(undefined),
    BoundingBox: z.object({ min: pt, max: pt }).optional().catch(undefined),
    SplineData: z.array(pt).optional().catch(undefined),
    location0: pt.optional().catch(undefined),
    location1: pt.optional().catch(undefined),
    Connected0: z.boolean().optional().catch(undefined),
    Connected1: z.boolean().optional().catch(undefined),
    ConnectedTo0: str.optional(),
    ConnectedTo1: str.optional(),
    ItemsPerMinute: num.optional(),
    PowerInfo: z.object({ CircuitGroupID: num.optional() }).passthrough().optional().catch(undefined),
    CircuitGroupID: num.optional(),
  })
  .passthrough();
export type PlanRaw = z.infer<typeof planSchema>;

/** Rectangle au sol : centre, taille, angle (degrés, sens du SVG) et altitude. */
export interface PlanBox { id: string; x: number; y: number; w: number; h: number; a: number; z: number }
export interface PlanJoint extends PlanBox { n: string; k: 'splitter' | 'merger' | 'lift' }
/** Tracé : suite plate x, y, x, y… en centimètres. */
export interface PlanLine { id: string; n: string; z: number; pts: number[] }
export interface PlanBelt extends PlanLine {
  mk: number;
  /** Débit maximal (objets par minute). */
  rate: number;
  from: string | null;
  to: string | null;
  /** Bouts non reliés. */
  open0: boolean;
  open1: boolean;
}
/** Câble et son réseau électrique (null : relié à aucune machine connue). */
export interface PlanCable extends PlanLine { g: number | null }
export interface PlanView { boxes: PlanBox[]; joints: PlanJoint[]; belts: PlanBelt[]; cables: PlanCable[]; pipes: PlanLine[]; rails: PlanLine[] }

/** Bâtiments que FRM renvoie avec une boîte vide : taille approchée (largeur × longueur, cm). */
const FALLBACK: Record<string, [number, number]> = {
  Build_GeneratorIntegratedBiomass_C: [400, 400],
  Build_StorageIntegrated_C: [200, 300],
};

const r = Math.round;

export function footprint(o: PlanRaw): PlanBox | null {
  const l = o.location;
  if (!l) return null;
  const b = o.BoundingBox;
  let w = b ? b.max.x - b.min.x : 0;
  let h = b ? b.max.y - b.min.y : 0;
  let ox = 0;
  let oy = 0;
  if (w >= 50 && h >= 50) {
    ox = (b!.max.x + b!.min.x) / 2 - l.x;
    oy = (b!.max.y + b!.min.y) / 2 - l.y;
  } else {
    const f = FALLBACK[o.ClassName];
    if (!f) return null;
    [w, h] = f;
  }
  const a = (((l.rotation - 90) % 360) + 360) % 360;
  const t = (a * Math.PI) / 180;
  return { id: o.ID, x: r(l.x + ox * Math.cos(t) - oy * Math.sin(t)), y: r(l.y + ox * Math.sin(t) + oy * Math.cos(t)), w: r(w), h: r(h), a: r(a * 10) / 10, z: r(l.z) };
}

/** Allège un tracé (Douglas-Peucker) : les points alignés à moins de `tol` cm près sont retirés. */
export function simplify(p: { x: number; y: number }[], tol = 15): { x: number; y: number }[] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const a = p[i]!;
    const b = p[j]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let far = -1;
    let max = tol;
    for (let k = i + 1; k < j; k++) {
      const q = p[k]!;
      const s = len2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2)) : 0;
      const d = Math.hypot(q.x - a.x - s * dx, q.y - a.y - s * dy);
      if (d > max) {
        max = d;
        far = k;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([i, far], [far, j]);
    }
  }
  return p.filter((_, i) => keep[i]);
}

function line(o: PlanRaw): PlanLine | null {
  const raw = o.SplineData && o.SplineData.length > 1 ? o.SplineData : o.location0 && o.location1 ? [o.location0, o.location1] : null;
  if (!raw) return null;
  const s = simplify(raw);
  return { id: o.ID, n: o.Name, z: r(Math.max(...raw.map((q) => q.z))), pts: s.flatMap((q) => [r(q.x), r(q.y)]) };
}

const lines = (list: PlanRaw[]) => list.map(line).filter((l): l is PlanLine => l !== null);
const markOf = (cls: string) => Number(/Mk(\d+)/i.exec(cls)?.[1] ?? 1);
const linked = (flag: boolean | undefined, id: string | undefined) => flag ?? Boolean(id && id !== 'None');

const CELL = 5_000;
const JOIN = 60;
type P3 = { x: number; y: number; z: number };

/**
 * Réseau de chaque câble. FRM ne le donne pas : les câbles qui partagent un point d'attache (poteau, prise)
 * forment une grappe, et la grappe prend le réseau des machines qu'elle touche (vérifié sur une vraie partie).
 */
export function cablesOf(cables: PlanRaw[], buildings: PlanRaw[]): PlanCable[] {
  const list = cables.flatMap((o) => {
    const l = line(o);
    return l && o.location0 && o.location1 ? [{ l, ends: [o.location0, o.location1] as P3[] }] : [];
  });
  const parent = list.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  // Points d'attache communs, à quelques centimètres près.
  const grid = new Map<string, { p: P3; i: number }[]>();
  list.forEach(({ ends }, i) => {
    for (const p of ends) {
      const [cx, cy, cz] = [Math.floor(p.x / JOIN), Math.floor(p.y / JOIN), Math.floor(p.z / JOIN)];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++)
            for (const o of grid.get(`${cx + a},${cy + b},${cz + c}`) ?? []) if (Math.hypot(o.p.x - p.x, o.p.y - p.y, o.p.z - p.z) < JOIN) parent[find(i)] = find(o.i);
      const k = `${cx},${cy},${cz}`;
      grid.set(k, [...(grid.get(k) ?? []), { p, i }]);
    }
  });
  // Machines raccordées, rangées par secteur.
  const near = new Map<string, { b: PlanBox; g: number; z0: number; z1: number }[]>();
  for (const o of buildings) {
    const g = o.PowerInfo?.CircuitGroupID ?? o.CircuitGroupID ?? -1;
    const b = g >= 0 ? footprint(o) : null;
    if (!b) continue;
    const box = o.BoundingBox && o.BoundingBox.max.z > o.BoundingBox.min.z ? o.BoundingBox : null;
    const m = { b, g, z0: (box ? box.min.z : b.z) - 300, z1: (box ? box.max.z : b.z + 1_000) + 300 };
    const rad = Math.hypot(b.w, b.h) / 2 + 30;
    for (let x = Math.floor((b.x - rad) / CELL); x <= Math.floor((b.x + rad) / CELL); x++)
      for (let y = Math.floor((b.y - rad) / CELL); y <= Math.floor((b.y + rad) / CELL); y++) near.set(`${x},${y}`, [...(near.get(`${x},${y}`) ?? []), m]);
  }
  const touches = (m: { b: PlanBox; z0: number; z1: number }, p: P3) => {
    if (p.z < m.z0 || p.z > m.z1) return false; // machine d'un autre étage
    const t = (-m.b.a * Math.PI) / 180;
    const dx = p.x - m.b.x;
    const dy = p.y - m.b.y;
    return Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) <= m.b.w / 2 + 30 && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) <= m.b.h / 2 + 30;
  };
  const votes = new Map<number, Map<number, number>>();
  list.forEach(({ ends }, i) => {
    for (const p of ends)
      for (const m of near.get(`${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`) ?? [])
        if (touches(m, p)) {
          const v = votes.get(find(i)) ?? new Map<number, number>();
          votes.set(find(i), v.set(m.g, (v.get(m.g) ?? 0) + 1));
        }
  });
  return list.map(({ l }, i) => ({ ...l, g: [...(votes.get(find(i)) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }));
}

export function buildPlan(input: { buildings: PlanRaw[]; joints: PlanRaw[]; lifts: PlanRaw[]; belts: PlanRaw[]; cables: PlanRaw[]; pipes: PlanRaw[]; rails: PlanRaw[] }): PlanView {
  const boxes = input.buildings.map(footprint).filter((b): b is PlanBox => b !== null);
  const conveyors = new Map([...input.belts, ...input.lifts].map((b) => [b.ID, b]));
  const names = new Map([...input.buildings, ...input.joints].map((b) => [b.ID, b.Recipe && b.Recipe !== b.Name ? `${b.Name} (${b.Recipe})` : b.Name]));
  /** Suit les convoyeurs bout à bout jusqu'au premier bâtiment ; null si la ligne ne mène nulle part. */
  const endOf = (start: PlanRaw, dir: 0 | 1): string | null => {
    const seen = new Set<string>();
    let cur = start;
    while (!seen.has(cur.ID)) {
      seen.add(cur.ID);
      const id = dir ? cur.ConnectedTo1 : cur.ConnectedTo0;
      if (!linked(dir ? cur.Connected1 : cur.Connected0, id)) return null;
      const next = conveyors.get(id ?? '');
      if (!next) return names.get(id ?? '') || 'other building';
      cur = next;
    }
    return null;
  };
  const joints: PlanJoint[] = [];
  for (const o of [...input.joints, ...input.lifts]) {
    const b = footprint(o);
    if (b) joints.push({ ...b, n: o.Name, k: /Lift/i.test(o.ClassName) ? 'lift' : /Merger/i.test(o.ClassName) ? 'merger' : 'splitter' });
  }
  const belts: PlanBelt[] = [];
  for (const o of input.belts) {
    const l = line(o);
    if (!l) continue;
    belts.push({ ...l, mk: markOf(o.ClassName), rate: r(o.ItemsPerMinute ?? 0), from: endOf(o, 0), to: endOf(o, 1), open0: !linked(o.Connected0, o.ConnectedTo0), open1: !linked(o.Connected1, o.ConnectedTo1) });
  }
  // Le plus haut par-dessus.
  const up = (a: { z: number }, b: { z: number }) => a.z - b.z;
  return { boxes: boxes.sort(up), joints: joints.sort(up), belts: belts.sort(up), cables: cablesOf(input.cables, input.buildings), pipes: lines(input.pipes).sort(up), rails: lines(input.rails).sort(up) };
}
