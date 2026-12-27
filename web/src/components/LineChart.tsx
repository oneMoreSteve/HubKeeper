import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { LOCALE, tx } from '../i18n';

/** Palette catégorielle validée (mode sombre) : l'ordre est fixe, jamais recyclé. */
export const SERIES_COLORS = ['#338ced', '#e76624', '#00a888'] as const;

export interface ChartSeries {
  key: string;
  name: string;
  color: string;
  values: (number | null)[];
}

interface Props {
  times: number[];
  series: ChartSeries[];
  unit?: string;
  height?: number;
  yMax?: number;
  /** Tracé en escalier (comptages : joueurs). */
  step?: boolean;
  /** Intervalles [début, fin] grisés (serveur hors ligne). */
  bands?: [number, number][];
  /** Repères verticaux (alertes). */
  markers?: { t: number; label: string }[];
  /** Écart (ms) au-delà duquel la courbe est interrompue. */
  gapMs: number;
  dayLabels?: boolean;
  /** Graduations entières seulement (comptages). */
  integer?: boolean;
  format?: (v: number) => string;
  ariaLabel: string;
}

const M = { top: 10, left: 40, bottom: 22 };
const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric' });
const fullFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export function LineChart({ times, series, unit = '', height = 170, yMax, step = false, bands = [], markers = [], gapMs, dayLabels = false, integer = false, format, ariaLabel }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  const fmt = format ?? ((v: number) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString(LOCALE) : (Math.round(v * 10) / 10).toLocaleString(LOCALE)));

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const direct = series.length >= 2 && series.length <= 4;
  const right = direct ? 100 : 12;
  const w = width - M.left - right;
  const h = height - M.top - M.bottom;
  const t0 = times[0] ?? 0;
  const t1 = Math.max(times[times.length - 1] ?? 1, t0 + 60_000);
  const max = useMemo(() => {
    const vals = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
    if (yMax) return yMax;
    const top = Math.max(1, ...vals);
    if (integer) return Math.max(2, Math.ceil(top / 4) * 4 >= top + 1 ? Math.ceil(top / 4) * 4 : Math.ceil((top + 1) / 4) * 4);
    return niceMax(top * 1.08);
  }, [series, yMax, integer]);
  const x = (t: number) => M.left + ((t - t0) / (t1 - t0)) * w;
  const y = (v: number) => M.top + h - (v / max) * h;

  const paths = series.map((s) => {
    let d = '';
    let prevT: number | null = null;
    let prevY: number | null = null;
    s.values.forEach((v, i) => {
      const t = times[i]!;
      if (v === null || (prevT !== null && t - prevT > gapMs)) {
        if (v === null) {
          prevT = null;
          prevY = null;
          return;
        }
        prevT = null;
      }
      const px = x(t).toFixed(1);
      const py = y(v).toFixed(1);
      if (prevT === null) d += `M${px},${py}`;
      else d += step ? `H${px}V${py}` : `L${px},${py}`;
      prevT = t;
      prevY = v;
    });
    void prevY;
    return d;
  });

  const yTicks = integer ? Array.from({ length: Math.min(max, 4) + 1 }, (_, i) => Math.round((i * max) / Math.min(max, 4))) : [0, max / 4, max / 2, (3 * max) / 4, max];
  const xTickCount = Math.max(2, Math.min(7, Math.floor(w / 90)));
  const xTicks = Array.from({ length: xTickCount }, (_, i) => t0 + ((t1 - t0) * i) / (xTickCount - 1));

  // étiquettes directes en bout de courbe, écartées si elles se chevauchent
  const endLabels = direct
    ? series
        .map((s) => {
          let idx = s.values.length - 1;
          while (idx >= 0 && s.values[idx] === null) idx--;
          return idx < 0 ? null : { s, v: s.values[idx]!, yy: y(s.values[idx]!) };
        })
        .filter((e): e is { s: ChartSeries; v: number; yy: number } => e !== null)
        .sort((a, b) => a.yy - b.yy)
        .map((e, i, arr) => {
          if (i > 0 && e.yy - arr[i - 1]!.yy < 13) e.yy = arr[i - 1]!.yy + 13;
          return e;
        })
    : [];

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - rect.left - M.left) / w) * (t1 - t0);
    let lo = 0;
    let hi = times.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (times[mid]! < t) lo = mid;
      else hi = mid;
    }
    setHover(Math.abs(times[lo]! - t) < Math.abs(times[hi]! - t) ? lo : hi);
  }

  const hx = hover !== null ? x(times[hover]!) : 0;
  const tipLeft = hover !== null && hx > width - 190;

  return (
    <div ref={box} className="relative w-full min-w-0 select-none overflow-hidden">
      {series.length >= 2 && (
        <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} /> {s.name}
            </span>
          ))}
        </div>
      )}
      <svg width={width} height={height} role="img" aria-label={ariaLabel} onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="touch-pan-y">
        {bands.map(([a, b], i) => (
          <rect key={i} x={x(a)} y={M.top} width={Math.max(2, x(b) - x(a))} height={h} className="fill-zinc-700/30">
            <title>{tx('Server unreachable')}</title>
          </rect>
        ))}
        {yTicks.map((v, i) => (
          <g key={i}>
            <line x1={M.left} x2={M.left + w} y1={y(v)} y2={y(v)} className="stroke-zinc-800" strokeWidth={1} />
            <text x={M.left - 6} y={y(v) + 4} textAnchor="end" className="fill-zinc-500 text-[0.6875rem]">
              {fmt(v)}
            </text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={i} x={x(t)} y={height - 6} textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'} className="fill-zinc-500 text-[0.6875rem]">
            {dayLabels ? dayFmt.format(t) : timeFmt.format(t)}
          </text>
        ))}
        {markers.map((m, i) => (
          <line key={i} x1={x(m.t)} x2={x(m.t)} y1={M.top} y2={M.top + h} stroke="#eb6263" strokeDasharray="3 3" strokeWidth={1}>
            <title>{m.label}</title>
          </line>
        ))}
        {paths.map((d, i) => (
          <path key={series[i]!.key} d={d} fill="none" stroke={series[i]!.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {endLabels.map((e) => (
          <g key={e.s.key}>
            <circle cx={M.left + w + 6} cy={e.yy} r={3} fill={e.s.color} />
            <text x={M.left + w + 13} y={e.yy + 4} className="fill-zinc-300 text-[0.6875rem]">
              {e.s.name.length > 13 ? `${e.s.name.slice(0, 12)}…` : e.s.name}
            </text>
          </g>
        ))}
        {hover !== null && (
          <g>
            <line x1={hx} x2={hx} y1={M.top} y2={M.top + h} className="stroke-zinc-500" strokeWidth={1} />
            {series.map((s) =>
              s.values[hover] !== null && s.values[hover] !== undefined ? (
                <circle key={s.key} cx={hx} cy={y(s.values[hover]!)} r={4} fill={s.color} className="stroke-zinc-900" strokeWidth={2} />
              ) : null,
            )}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-6 z-10 min-w-36 rounded-lg border border-zinc-700 bg-zinc-900/95 px-3 py-2 text-xs shadow-lg"
          style={tipLeft ? { right: width - hx + 10 } : { left: hx + 10 }}
        >
          <div className="mb-1 text-zinc-400">{fullFmt.format(times[hover]!)}</div>
          {series.map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="inline-block size-2 rounded-full" style={{ background: s.color }} /> {s.name}
              </span>
              <span className="whitespace-nowrap tabular-nums text-zinc-100">{s.values[hover] === null || s.values[hover] === undefined ? '—' : `${fmt(s.values[hover]!)}${unit ? ` ${unit}` : ''}`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
