import { X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef } from 'react';
import type { PlanBelt, PlanCable, PlanJoint, PlanLine, PlanResponse } from '../../api/types';
import { tx } from '../../i18n';

/** Couleur d'un convoyeur selon son niveau (Mk.1 à Mk.6), distincte des couleurs d'état. */
export const BELT_COLOR = ['#d4d4d8', '#38bdf8', '#a78bfa', '#fde047', '#f472b6', '#fb923c'];
export const beltColor = (mk: number) => BELT_COLOR[Math.min(BELT_COLOR.length, Math.max(1, mk)) - 1]!;
const JOINT: Record<PlanJoint['k'], string> = { splitter: tx('Sp'), merger: tx('Me'), lift: '↕' };
/** Largeur d'un convoyeur au sol et écart entre deux flèches de sens (cm). */
const BELT_W = 130;
const ARROW_GAP = 500;

const pathOf = (pts: number[]) => {
  let d = '';
  for (let i = 0; i + 1 < pts.length; i += 2) d += `${i ? 'L' : 'M'}${pts[i]} ${pts[i + 1]}`;
  return d;
};

/** Chevrons le long du tracé, dans le sens de circulation. */
function arrowsOf(pts: number[]): string {
  let d = '';
  let next = ARROW_GAP / 2;
  let done = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const [x0, y0, x1, y1] = [pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (!len) continue;
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    for (; next <= done + len; next += ARROW_GAP) {
      const x = x0 + ux * (next - done);
      const y = y0 + uy * (next - done);
      const p = (f: number, s: number) => `${Math.round(x + ux * f - uy * s)} ${Math.round(y + uy * f + ux * s)}`;
      d += `M${p(-35, -45)}L${p(35, 0)}L${p(-35, 45)}`;
    }
    done += len;
  }
  return d;
}

type Bounds = { x0: number; y0: number; x1: number; y1: number };
const inside = (pts: number[], b: Bounds) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]!);
    x1 = Math.max(x1, pts[i]!);
    y0 = Math.min(y0, pts[i + 1]!);
    y1 = Math.max(y1, pts[i + 1]!);
  }
  return x0 <= b.x1 && x1 >= b.x0 && y0 <= b.y1 && y1 >= b.y0;
};

function Lines({ list, color, width, dash, b }: { list: PlanLine[]; color: string; width: number; dash?: string; b: Bounds }) {
  return (
    <>
      {list.filter((l) => inside(l.pts, b)).map((l) => (
        <path key={l.id} d={pathOf(l.pts)} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dash} strokeLinejoin="round" opacity={0.85} className="pointer-events-none" />
      ))}
    </>
  );
}

/**
 * Plan au sol : convoyeurs (avec leur sens), séparateurs, groupeurs, élévateurs, tuyaux et rails.
 * Dessiné en centimètres du monde et mémorisé : la carte se redessine à chaque image pendant un suivi,
 * ce calque seulement quand on change de secteur (`x0…y1`) ou de palier de zoom (`px`).
 */
export const PlanLayer = memo(function PlanLayer({ plan, belts, pipes, x0, y0, x1, y1, px, selected, onBelt }: {
  plan: PlanResponse;
  belts: boolean;
  pipes: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  px: number;
  selected: string | null;
  onBelt: (b: PlanBelt) => void;
}) {
  const shapes = useMemo(() => plan.belts.map((b) => ({ b, d: pathOf(b.pts), arrows: arrowsOf(b.pts) })), [plan]);
  const b: Bounds = { x0, y0, x1, y1 };
  const w = Math.max(BELT_W, px * 2.5);
  return (
    <g>
      {pipes && <Lines list={plan.rails} color="#a16207" width={Math.max(200, px * 3)} b={b} />}
      {pipes && <Lines list={plan.pipes} color="#fdba74" width={Math.max(120, px * 2)} b={b} />}
      {belts &&
        shapes
          .filter((s) => inside(s.b.pts, b))
          .map(({ b: belt, d, arrows }) => (
            <g
              key={belt.id}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onBelt(belt);
              }}
            >
              <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(260, px * 16)} pointerEvents="stroke" />
              <path d={d} fill="none" stroke={selected === belt.id ? '#fafafa' : '#09090b'} strokeWidth={w + Math.max(60, px * 1.6)} strokeLinejoin="round" />
              <path d={d} fill="none" stroke={beltColor(belt.mk)} strokeWidth={w} strokeLinejoin="round" opacity={0.9} />
              {px <= 32 && <path d={arrows} fill="none" stroke="#09090b" strokeWidth={26} strokeLinecap="round" strokeLinejoin="round" />}
              {/* Bout non relié : point rouge. */}
              {belt.open0 && <circle cx={belt.pts[0]} cy={belt.pts[1]} r={Math.max(120, px * 4)} fill="#ef4444" stroke="#09090b" strokeWidth={Math.max(30, px)} />}
              {belt.open1 && <circle cx={belt.pts[belt.pts.length - 2]} cy={belt.pts[belt.pts.length - 1]} r={Math.max(120, px * 4)} fill="#ef4444" stroke="#09090b" strokeWidth={Math.max(30, px)} />}
              <title>{`${belt.n} — ${belt.rate}/min max`}</title>
            </g>
          ))}
      {belts &&
        plan.joints
          .filter((j) => j.x >= x0 && j.x <= x1 && j.y >= y0 && j.y <= y1)
          .map((j) => (
            <g key={j.id}>
              <rect x={j.x - j.w / 2} y={j.y - j.h / 2} width={j.w} height={j.h} rx={50} transform={`rotate(${j.a} ${j.x} ${j.y})`} fill="#27272a" stroke="#d4d4d8" strokeWidth={30} />
              {px <= 32 && (
                <text x={j.x} y={j.y} fontSize={Math.min(j.w, j.h) * 0.55} fontWeight={800} fill="#fafafa" textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none">
                  {JOINT[j.k]}
                </text>
              )}
              <title>{j.n}</title>
            </g>
          ))}
    </g>
  );
});

/** Tous les convoyeurs vus de loin : un tracé par niveau, d'épaisseur fixe à l'écran (rien à redessiner en zoomant). */
export const FarBelts = memo(function FarBelts({ belts }: { belts: PlanBelt[] }) {
  const paths = useMemo(() => {
    const by = new Map<string, string>();
    for (const b of belts) by.set(beltColor(b.mk), (by.get(beltColor(b.mk)) ?? '') + pathOf(b.pts));
    return [...by];
  }, [belts]);
  return (
    <g className="pointer-events-none" fill="none" strokeLinejoin="round" strokeLinecap="round">
      {paths.map(([c, d]) => <path key={c} d={d} stroke={c} strokeWidth={2.5} vectorEffect="non-scaling-stroke" opacity={0.8} />)}
    </g>
  );
});

/** Couleur d'un réseau électrique, liée à son numéro ; le numéro est aussi écrit sur la carte. Le rouge reste réservé aux coupures. */
const NET_COLOR = ['#22d3ee', '#e879f9', '#a3e635', '#fef08a', '#a5b4fc', '#5eead4', '#fda4af', '#d6b88d'];
export const NET_DEAD = '#ef4444';
export const netColor = (g: number | null) => (g === null || g < 0 ? '#a1a1aa' : NET_COLOR[g % NET_COLOR.length]!);

/** Câbles, un tracé par réseau ; un réseau sans courant est rouge et pointillé. `px` : cm du monde par pixel, pour les numéros. */
export const CableLayer = memo(function CableLayer({ cables, hidden, dead, px }: { cables: PlanCable[]; hidden: ReadonlySet<number>; dead: ReadonlySet<number>; px: number }) {
  const nets = useMemo(() => {
    const by = new Map<number | null, PlanCable[]>();
    for (const c of cables) by.set(c.g, [...(by.get(c.g) ?? []), c]);
    return [...by].map(([g, list]) => {
      // Numéro posé sur le câble le plus proche du centre du réseau.
      const mids = list.map((c) => ({ x: (c.pts[0]! + c.pts[c.pts.length - 2]!) / 2, y: (c.pts[1]! + c.pts[c.pts.length - 1]!) / 2 }));
      const cx = mids.reduce((n, m) => n + m.x, 0) / mids.length;
      const cy = mids.reduce((n, m) => n + m.y, 0) / mids.length;
      const at = mids.reduce((a, m) => (Math.hypot(m.x - cx, m.y - cy) < Math.hypot(a.x - cx, a.y - cy) ? m : a));
      return { g, d: list.map((c) => pathOf(c.pts)).join(''), at };
    });
  }, [cables]);
  return (
    <g className="pointer-events-none">
      {nets.filter((n) => n.g === null || !hidden.has(n.g)).map((n) => {
        const off = n.g !== null && dead.has(n.g);
        const color = off ? NET_DEAD : netColor(n.g);
        return (
          <g key={String(n.g)}>
            <path d={n.d} fill="none" stroke="#09090b" strokeWidth={4} vectorEffect="non-scaling-stroke" opacity={0.6} />
            <path d={n.d} fill="none" stroke={color} strokeWidth={1.8} strokeDasharray={off ? '6 5' : undefined} vectorEffect="non-scaling-stroke" />
            {n.g !== null && (
              <text x={n.at.x} y={n.at.y} fontSize={12 * px} fontWeight={800} fill={color} stroke="#09090b" strokeWidth={3.5 * px} paintOrder="stroke" textAnchor="middle" dominantBaseline="central" className="select-none">
                ⚡{n.g}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
});

function Row({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-zinc-400">{label}</span>
      <span className={`text-right font-semibold ${tone}`}>{value}</span>
    </div>
  );
}

/** Fiche d'un convoyeur : niveau, débit maximal, d'où il vient et où il va. */
export function BeltSheet({ belt, onClose }: { belt: PlanBelt | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!belt) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [belt, onClose]);
  if (!belt) return null;
  const none = tx('not connected');
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/50 md:items-end md:justify-start md:bg-transparent md:p-6 md:pt-24" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={belt.n}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[75vh] w-full space-y-3 overflow-y-auto rounded-t-3xl border-t border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:max-w-sm md:rounded-3xl md:border md:shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <span className="mt-1 h-3 w-10 shrink-0 rounded-full" style={{ background: beltColor(belt.mk) }} aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{tx('Conveyor')}</div>
            <h2 className="text-lg font-bold leading-snug">{belt.n}</h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={tx('Close')} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
            <X className="size-5" />
          </button>
        </div>
        <div className="divide-y divide-zinc-800">
          <Row label={tx('Maximum rate')} value={`${belt.rate} objets/min`} />
          <Row label={tx('Comes from')} value={belt.from ?? none} tone={belt.from ? '' : 'text-red-300'} />
          <Row label={tx('Goes to')} value={belt.to ?? none} tone={belt.to ? '' : 'text-red-300'} />
        </div>
        {(belt.open0 || belt.open1) && <p className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-200">{belt.open0 && belt.open1 ? tx('Neither end is connected.') : belt.open0 ? tx('The input of this conveyor is not connected.') : tx('The output of this conveyor is not connected.')}</p>}
        <p className="text-xs text-zinc-500">{tx('The game provides the conveyor’s capacity, not what is currently moving on it.')}</p>
      </div>
    </div>
  );
}
