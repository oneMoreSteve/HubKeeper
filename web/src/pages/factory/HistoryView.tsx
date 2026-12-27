import { Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useHistory, useJournal } from '../../api/queries';
import type { HistorySample } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LineChart, SERIES_COLORS, type ChartSeries } from '../../components/LineChart';
import { Button, Card, EmptyState, Spinner, inputClass } from '../../components/ui';
import { formatDate } from '../../lib/format';

type Range = '24h' | '7d';

/** Intervalles où le serveur était injoignable (grisés sur les courbes). */
function offlineBands(points: HistorySample[]): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = null;
  for (const p of points) {
    if (p.on < 0.5 && start === null) start = p.t;
    if (p.on >= 0.5 && start !== null) {
      out.push([start, p.t]);
      start = null;
    }
  }
  if (start !== null) out.push([start, points[points.length - 1]!.t]);
  return out;
}

export function HistoryView() {
  const [range, setRange] = useState<Range>('24h');
  const alerts = useJournal({ kinds: ['alert'], limit: 500 });
  const markers = useMemo(
    () => (alerts.data?.events ?? []).filter((e) => e.level === 'critical' || e.level === 'warning').map((e) => ({ t: e.at, label: e.title })),
    [alerts.data],
  );
  const [table, setTable] = useState(false);
  const q = useHistory(range);
  const points = useMemo(() => q.data?.points ?? [], [q.data]);
  const items = q.data?.items ?? [];
  const [item, setItem] = useState('');
  const selectedItem = item && items.includes(item) ? item : items[0] ?? '';

  const times = useMemo(() => points.map((p) => p.t), [points]);
  const bands = useMemo(() => offlineBands(points), [points]);
  const gapMs = (q.data?.stepSec ?? 60) * 1000 * 2.5;
  const dayLabels = range === '7d';
  const pick = (f: (p: HistorySample) => number | undefined) => points.map((p) => (p.on < 0.5 ? null : f(p) ?? null));
  const has = (f: (p: HistorySample) => number | undefined) => points.some((p) => f(p) !== undefined);
  const inRange = markers.filter((m) => times.length > 1 && m.t >= times[0]! && m.t <= times[times.length - 1]!);

  const charts: { title: string; series: ChartSeries[]; unit?: string; yMax?: number; step?: boolean; integer?: boolean; format?: (v: number) => string }[] = [];
  charts.push({ title: 'Joueurs connectés', series: [{ key: 'pl', name: 'Joueurs', color: SERIES_COLORS[0], values: pick((p) => p.pl) }], step: range === '24h', integer: true, format: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)) });
  if (has((p) => p.cons))
    charts.push({
      title: 'Énergie',
      unit: 'MW',
      series: [
        { key: 'cons', name: 'Consommation', color: SERIES_COLORS[0], values: pick((p) => p.cons) },
        { key: 'cap', name: 'Capacité', color: SERIES_COLORS[1], values: pick((p) => p.cap) },
      ],
    });
  if (has((p) => p.mt))
    charts.push({ title: 'Machines en production', unit: '%', yMax: 100, series: [{ key: 'mp', name: 'En production', color: SERIES_COLORS[0], values: pick((p) => (p.mt ? (100 * (p.mp ?? 0)) / p.mt : undefined)) }] });
  if (has((p) => p.batt)) charts.push({ title: 'Batteries', unit: '%', yMax: 100, series: [{ key: 'batt', name: 'Charge', color: SERIES_COLORS[0], values: pick((p) => p.batt) }] });
  charts.push({ title: 'Performance du serveur', unit: 'ticks/s', yMax: 32, series: [{ key: 'tick', name: 'Tick rate', color: SERIES_COLORS[0], values: pick((p) => p.tick) }] });

  const tableRows = useMemo(() => {
    const every = Math.max(1, Math.floor(points.length / 24));
    return points.filter((_, i) => i % every === 0 || i === points.length - 1).reverse();
  }, [points]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1" role="group" aria-label="Période">
          {(['24h', '7d'] as const).map((r) => (
            <button key={r} onClick={() => setRange(r)} className={`rounded-full border px-3 py-1 text-sm ${range === r ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-400'}`}>
              {r === '24h' ? '24 heures' : '7 jours'}
            </button>
          ))}
        </div>
        <Button variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => setTable(!table)} aria-pressed={table}>
          <Table2 className="size-3.5" /> {table ? 'Courbes' : 'Tableau'}
        </Button>
      </div>

      {q.isLoading && <Spinner />}
      {q.error && <ErrorBanner error={q.error} />}
      {q.data && points.length < 2 && (
        <EmptyState>
          L’historique se remplit : une mesure par minute{range === '7d' ? ', une moyenne toutes les 10 minutes' : ''}.
          {points[0] && ` Premier point le ${formatDate(new Date(points[0].t))}.`}
        </EmptyState>
      )}

      {points.length >= 2 && !table && (
        <div className="grid gap-4 lg:grid-cols-2">
          {charts.map((c) => (
            <Card key={c.title} title={c.title}>
              <LineChart times={times} series={c.series} unit={c.unit} yMax={c.yMax} step={c.step} integer={c.integer} bands={bands} markers={inRange} gapMs={gapMs} dayLabels={dayLabels} format={c.format} ariaLabel={c.title} />
            </Card>
          ))}
          {items.length > 0 && (
            <Card
              title="Production d’un article"
              className="lg:col-span-2"
              actions={
                <select className={`${inputClass} w-auto py-1 text-xs`} value={selectedItem} onChange={(e) => setItem(e.target.value)} aria-label="Article">
                  {items.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              }
            >
              <LineChart
                times={times}
                unit="/min"
                bands={bands}
                markers={inRange}
                gapMs={gapMs}
                dayLabels={dayLabels}
                ariaLabel={`Production et consommation de ${selectedItem}`}
                series={[
                  { key: 'p', name: 'Production', color: SERIES_COLORS[0], values: pick((p) => p.it?.[selectedItem]?.[0]) },
                  { key: 'c', name: 'Consommation', color: SERIES_COLORS[1], values: pick((p) => p.it?.[selectedItem]?.[1]) },
                ]}
              />
            </Card>
          )}
        </div>
      )}

      {points.length >= 2 && table && (
        <Card title="Relevés">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-zinc-500">
                <tr>
                  <th className="py-1 pr-3">Moment</th>
                  <th className="py-1 pr-3">Serveur</th>
                  <th className="py-1 pr-3 text-right">Joueurs</th>
                  <th className="py-1 pr-3 text-right">Ticks/s</th>
                  <th className="py-1 pr-3 text-right">Conso (MW)</th>
                  <th className="py-1 pr-3 text-right">Capacité (MW)</th>
                  <th className="py-1 text-right">Machines</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800 tabular-nums">
                {tableRows.map((p) => (
                  <tr key={p.t}>
                    <td className="py-1 pr-3">{formatDate(new Date(p.t))}</td>
                    <td className="py-1 pr-3">{p.on >= 0.5 ? 'en ligne' : 'injoignable'}</td>
                    <td className="py-1 pr-3 text-right">{range === '24h' ? p.pl : p.pl.toFixed(1)}</td>
                    <td className="py-1 pr-3 text-right">{p.tick}</td>
                    <td className="py-1 pr-3 text-right">{p.cons ?? '—'}</td>
                    <td className="py-1 pr-3 text-right">{p.cap ?? '—'}</td>
                    <td className="py-1 text-right">{p.mt ? `${Math.round(p.mp ?? 0)} / ${Math.round(p.mt)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {inRange.length > 0 && !table && <p className="text-xs text-zinc-500">Traits rouges pointillés : alertes usine. Zones grisées : serveur injoignable.</p>}
    </div>
  );
}
