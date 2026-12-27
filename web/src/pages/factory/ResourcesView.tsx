import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useFactoryView } from '../../api/queries';
import type { Purity, ResourcesResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { LOCALE, tx } from '../../i18n';

const PURITY_LABEL: Record<Purity, string> = { Pure: tx('pure'), Normal: tx('normal'), Impure: tx('impure') };
const PURITY_CLASS: Record<Purity, string> = { Pure: 'bg-emerald-500/20 text-emerald-300', Normal: 'bg-sky-500/20 text-sky-300', Impure: 'bg-zinc-700 text-zinc-300' };
const n = (v: number) => (Math.round(v * 10) / 10).toLocaleString(LOCALE);

export function ResourcesView() {
  const q = useFactoryView<ResourcesResponse>('resources', 60_000);
  const [open, setOpen] = useState<string | null>(null);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  const d = q.data!;
  const exploited = d.byResource.filter((r) => r.extractors > 0);
  const untouched = d.byResource.filter((r) => r.extractors === 0 && r.nodes.total > 0);

  return (
    <div className="space-y-4">
      <Card title={tx('Extraction by resource')} actions={<span className="text-xs text-zinc-500">{tx('updated {0}', formatTime(d.at))}</span>}>
        {exploited.length === 0 && <EmptyState>{tx('No miner or extractor.')}</EmptyState>}
        <ul className="divide-y divide-zinc-800">
          {exploited.map((r) => {
            const isOpen = open === r.name;
            const ex = d.extractors.filter((e) => e.resource === r.name);
            const pct = r.max > 0 ? (r.current / r.max) * 100 : 0;
            const free = r.nodes.free;
            return (
              <li key={r.name} className="py-2">
                <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(isOpen ? null : r.name)} aria-expanded={isOpen}>
                  {isOpen ? <ChevronDown className="size-4 shrink-0 text-zinc-500" /> : <ChevronRight className="size-4 shrink-0 text-zinc-500" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{r.name}</span>
                      <span className="text-sm tabular-nums text-zinc-300">
                        {n(r.current)} <span className="text-zinc-500">{tx('/ {0} per min', n(r.max))}</span>
                      </span>
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-zinc-800">
                      <span className={`block h-full rounded-full ${pct >= 90 ? 'bg-emerald-500' : 'bg-amber-400'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                    </span>
                    <span className="mt-1 block text-xs text-zinc-500">{tx('{0}/{1} running · {2}/{3} nodes in use{4}', r.producing, r.extractors, r.nodes.exploited, r.nodes.total, free.Pure + free.Normal + free.Impure > 0 && tx(' · free: {0}', [free.Pure && `${free.Pure} ${PURITY_LABEL.Pure}`, free.Normal && `${free.Normal} ${PURITY_LABEL.Normal}`, free.Impure && `${free.Impure} ${PURITY_LABEL.Impure}`].filter(Boolean).join(', ')))}</span>
                  </span>
                </button>
                {isOpen && (
                  <ul className="mt-2 space-y-1 pl-6 text-sm">
                    {ex.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center gap-2">
                        <span className={`inline-block size-2 rounded-full ${e.isProducing ? 'bg-emerald-400' : e.isPaused ? 'bg-zinc-500' : 'bg-red-500'}`} />
                        <span>{e.name}</span>
                        {e.purity && <span className={`rounded px-1.5 py-0.5 text-xs ${PURITY_CLASS[e.purity]}`}>{PURITY_LABEL[e.purity]}</span>}
                        <span className="text-xs tabular-nums text-zinc-500">
                          {n(e.current)}/{n(e.max)} /min{e.speed !== 100 ? ` · ${e.speed} %` : ''}
                          {!e.isProducing && (e.isPaused ? tx(' · paused') : tx(' · stopped (output full?)'))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      {untouched.length > 0 && (
        <Card title={tx('Resources not in use yet')}>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {untouched.map((r) => (
              <li key={r.name} className="flex justify-between gap-2 rounded-lg bg-zinc-950/40 px-3 py-2">
                <span>{r.name}</span>
                <span className="text-xs text-zinc-400">
                  {[r.nodes.free.Pure && `${r.nodes.free.Pure} ${PURITY_LABEL.Pure}`, r.nodes.free.Normal && `${r.nodes.free.Normal} ${PURITY_LABEL.Normal}`, r.nodes.free.Impure && `${r.nodes.free.Impure} ${PURITY_LABEL.Impure}`].filter(Boolean).join(' · ') || tx('{0} node(s)', r.nodes.total)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
