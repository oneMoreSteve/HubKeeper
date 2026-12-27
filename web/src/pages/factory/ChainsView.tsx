import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFactoryView } from '../../api/queries';
import type { ChainRecipe, ChainsResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner, inputClass } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { LOCALE, tx } from '../../i18n';

const W = 176;
const H = 52;
const GX = 70;
const GY = 14;
const n = (v: number) => (Math.round(v * 10) / 10).toLocaleString(LOCALE);

/** Disposition en colonnes par niveau ; ordre dans la colonne par barycentre des fournisseurs (moins de croisements). */
function layout(data: ChainsResponse) {
  const byLevel = new Map<number, ChainRecipe[]>();
  for (const r of data.recipes) byLevel.set(r.level, [...(byLevel.get(r.level) ?? []), r]);
  const levels = [...byLevel.keys()].sort((a, b) => a - b);
  const pos = new Map<string, { x: number; y: number }>();
  const index = new Map<string, number>();
  levels.forEach((lv, col) => {
    const list = byLevel.get(lv)!;
    if (col > 0) {
      const bary = (r: ChainRecipe) => {
        const src = data.edges.filter((e) => e.to === r.key).map((e) => index.get(e.from)).filter((i): i is number => i !== undefined);
        return src.length ? src.reduce((a, b) => a + b, 0) / src.length : 1e6;
      };
      list.sort((a, b) => bary(a) - bary(b) || a.label.localeCompare(b.label));
    } else list.sort((a, b) => a.label.localeCompare(b.label));
    list.forEach((r, row) => {
      index.set(r.key, row);
      pos.set(r.key, { x: col * (W + GX), y: row * (H + GY) });
    });
  });
  const rows = Math.max(1, ...[...byLevel.values()].map((l) => l.length));
  return { pos, width: levels.length * (W + GX) - GX, height: rows * (H + GY) - GY };
}

export function ChainsView() {
  const q = useFactoryView<ChainsResponse>('chains', 60_000);
  const [focus, setFocus] = useState('');
  const [hover, setHover] = useState<string | null>(null);
  const data = q.data;
  const lay = useMemo(() => (data ? layout(data) : null), [data]);

  /** Recettes en amont d'un produit (sa chaîne complète). */
  const upstream = useMemo(() => {
    if (!data || !focus) return null;
    const set = new Set<string>();
    const stack = data.items.find((i) => i.name === focus)?.producers.slice() ?? [];
    while (stack.length) {
      const k = stack.pop()!;
      if (set.has(k)) continue;
      set.add(k);
      for (const e of data.edges) if (e.to === k) stack.push(e.from);
    }
    return set;
  }, [data, focus]);

  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  if (!data || !lay || data.recipes.length === 0) return <EmptyState>{tx('No machines recorded yet (up to 1 min after startup).')}</EmptyState>;

  const finals = data.items.filter((i) => i.status === 'final');
  const maxDemand = Math.max(1, ...data.edges.map((e) => e.demand));
  const dim = (k: string) => (upstream && !upstream.has(k) ? 0.18 : 1);
  const hoverEdges = hover ? new Set(data.edges.filter((e) => e.from === hover || e.to === hover).map((e) => `${e.from}>${e.to}>${e.item}`)) : null;

  return (
    <div className="space-y-4">
      <Card title={tx('Bottlenecks')} actions={<span className="text-xs text-zinc-500">{tx('updated {0}', formatTime(data.at))}</span>}>
        {data.bottlenecks.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-emerald-300">
            <CheckCircle2 className="size-4" />{' '}{tx('Every intermediate item is produced at least as fast as it is needed.')}</p>
        ) : (
          <ul className="space-y-1.5">
            {data.bottlenecks.map((b) => (
              <li key={b.item} className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-300" />
                <span>
                  <button className="font-semibold underline-offset-2 hover:underline" onClick={() => setFocus(b.item)}>
                    {b.item}
                  </button>{' '}{tx(': produced {0} /min, needed {1} /min, short by', n(b.produced), n(b.demand))}{' '}<strong>{n(b.deficit)} /min</strong>
                  <span className="text-zinc-400">{' '}{tx('· for {0}', b.consumers.join(', '))}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={tx('Production chains')}
        actions={
          <select className={`${inputClass} w-auto max-w-44 py-1 text-xs`} value={focus} onChange={(e) => setFocus(e.target.value)} aria-label={tx('Isolate a product’s chain')}>
            <option value="">{tx('Whole factory#2')}</option>
            <optgroup label={tx('End products')}>
              {finals.map((i) => (
                <option key={i.name} value={i.name}>
                  {i.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={tx('All items')}>
              {data.items
                .filter((i) => i.status !== 'final' && i.producers.length)
                .map((i) => (
                  <option key={i.name} value={i.name}>
                    {i.name}
                  </option>
                ))}
            </optgroup>
          </select>
        }
      >
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm border border-sky-500" /> extraction</span>
          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm border border-zinc-600" />{' '}{tx('recipe running')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm border border-amber-400" />{' '}{tx('running slow')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-4 rounded-sm border border-red-500" />{' '}{tx('machines stopped')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-red-500" />{' '}{tx('item in shortage')}</span>
        </div>
        <div className="overflow-x-auto rounded-lg bg-zinc-950 p-3">
          <svg width={lay.width + 2} height={lay.height + 2} role="img" aria-label={tx('Production chain graph')}>
            {data.edges.map((e) => {
              const a = lay.pos.get(e.from);
              const b = lay.pos.get(e.to);
              if (!a || !b) return null;
              const x1 = a.x + W;
              const y1 = a.y + H / 2;
              const x2 = b.x;
              const y2 = b.y + H / 2;
              const mid = x2 > x1 ? (x1 + x2) / 2 : x1 + GX / 2;
              const id = `${e.from}>${e.to}>${e.item}`;
              const hl = hoverEdges?.has(id);
              const op = Math.min(dim(e.from), dim(e.to)) * (hoverEdges && !hl ? 0.25 : 1);
              return (
                <path
                  key={id}
                  d={`M${x1},${y1} C${mid},${y1} ${x2 > x1 ? mid : x2 - GX / 2},${y2} ${x2},${y2}`}
                  fill="none"
                  stroke={e.short ? '#ef4444' : hl ? '#e4e4e7' : '#52525b'}
                  strokeWidth={1.5 + (3.5 * e.demand) / maxDemand}
                  opacity={op}
                >
                  <title>{tx('{0}: {1} / {2} per min{3}', e.item, n(e.current), n(e.demand), e.short ? tx(' (shortage)') : '')}</title>
                </path>
              );
            })}
            {data.recipes.map((r) => {
              const p = lay.pos.get(r.key)!;
              const stroke = r.extraction ? '#0ea5e9' : r.problems > 0 && r.producing < r.count ? '#ef4444' : r.efficiency < 90 ? '#fbbf24' : '#52525b';
              const out = r.outputs[0];
              return (
                <g key={r.key} transform={`translate(${p.x},${p.y})`} opacity={dim(r.key)} onPointerEnter={() => setHover(r.key)} onPointerLeave={() => setHover(null)} className="cursor-default">
                  <rect width={W} height={H} rx={8} fill="#18181b" stroke={stroke} strokeWidth={1.5} />
                  <text x={10} y={20} fill="#f4f4f5" fontSize={12.5} fontWeight={500}>
                    {r.label.length > 24 ? `${r.label.slice(0, 23)}…` : r.label}
                  </text>
                  <text x={10} y={38} fill="#a1a1aa" fontSize={11}>
                    {`${r.producing}/${r.count} · ${r.efficiency} %${out ? ` · ${n(out.current)}/min` : ''}`}
                  </text>
                  <title>
                    {`${r.label} — ${r.count} × ${r.machine}\n${r.inputs.map((i) => `← ${i.item} ${n(i.current)}/${n(i.max)}`).join('\n')}${r.inputs.length ? '\n' : ''}${r.outputs.map((o) => `→ ${o.item} ${n(o.current)}/${n(o.max)}`).join('\n')}`}
                  </title>
                </g>
              );
            })}
          </svg>
        </div>
        <p className="mt-2 text-xs text-zinc-500">{tx('Left to right: from extraction to end products. Link thickness follows demand; hover a recipe to see its inputs and outputs.')}</p>
      </Card>
    </div>
  );
}
