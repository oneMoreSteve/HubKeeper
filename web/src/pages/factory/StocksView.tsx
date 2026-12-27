import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFactoryView } from '../../api/queries';
import type { StocksResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner, Stat, inputClass } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { LOCALE, tx } from '../../i18n';

const n = (v: number) => Math.round(v).toLocaleString(LOCALE);
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function Fill({ pct, warnAt = 90 }: { pct: number; warnAt?: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
      <div className={`h-full rounded-full ${pct >= warnAt ? 'bg-amber-400' : 'bg-sky-500'}`} style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}

export function StocksView() {
  const q = useFactoryView<StocksResponse>('stocks', 60_000);
  const [search, setSearch] = useState('');
  const items = useMemo(() => {
    const list = q.data?.items ?? [];
    const s = norm(search.trim());
    return s ? list.filter((i) => norm(i.name).includes(s)) : list;
  }, [q.data, search]);

  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  const d = q.data!;
  const full = d.containers.filter((c) => c.fill >= 90);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat label={tx('Containers')} value={d.summary.containers} />
        <Stat label={tx('Almost full')} value={d.summary.nearlyFull} hint={tx('≥ 90 % of slots')} />
        <Stat label={tx('Empty')} value={d.summary.empty} />
      </div>

      <Card
        title={tx('Where is… stored?')}
        actions={<span className="text-xs text-zinc-500">{tx('updated {0}', formatTime(d.at))}</span>}
      >
        <label className="relative mb-3 block">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
          <input className={`${inputClass} pl-9`} placeholder={tx('reinforced plate')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={tx('Search for an item')} />
        </label>
        {items.length === 0 && <EmptyState>{search ? tx('No “{0}” in stock.', search) : tx('No item stored.')}</EmptyState>}
        <ul className="divide-y divide-zinc-800">
          {items.slice(0, search ? 50 : 15).map((i) => (
            <li key={i.className || i.name} className="py-2 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{i.name}</span>
                <span className="tabular-nums">{n(i.total)}</span>
              </div>
              <div className="mt-0.5 text-xs text-zinc-500">
                {i.depot > 0 && <span>{tx('depot {0}', n(i.depot))}</span>}
                {i.depot > 0 && i.where.length > 0 && ' · '}
                {i.where.slice(0, 4).map((w, k) => (
                  <span key={w.id}>
                    {k > 0 && ' · '}
                    {w.name} {n(w.amount)}
                  </span>
                ))}
                {i.where.length > 4 && tx(' · +{0} container(s)', i.where.length - 4)}
              </div>
            </li>
          ))}
        </ul>
        {!search && items.length > 15 && <p className="mt-2 text-xs text-zinc-500">{tx('The 15 most stocked items. Type a name to search among all {0}.', items.length)}</p>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tx('Dimensional Depot')}>
          {d.depot.length === 0 && <EmptyState>{tx('Depot empty or not unlocked yet.')}</EmptyState>}
          <ul className="space-y-2">
            {d.depot.map((x) => (
              <li key={x.className || x.name} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span>{x.name}</span>
                  <span className="tabular-nums text-zinc-400">
                    {n(x.amount)}
                    {x.limit ? ` / ${n(x.limit)}` : ''}
                  </span>
                </div>
                {x.fill !== null && <Fill pct={x.fill} warnAt={100} />}
              </li>
            ))}
          </ul>
        </Card>
        <Card title={full.length ? tx('Containers almost full ({0})', full.length) : tx('Containers')}>
          <ul className="space-y-2">
            {(full.length ? full : d.containers).slice(0, 12).map((c) => (
              <li key={c.id} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span className="truncate">{c.name}</span>
                  <span className="shrink-0 tabular-nums text-zinc-400">
                    {c.slotsUsed}/{c.slots} · {c.fill} %
                  </span>
                </div>
                <Fill pct={c.fill} />
                {c.items.length > 0 && <div className="mt-0.5 truncate text-xs text-zinc-500">{c.items.slice(0, 3).map((i) => `${i.name} ${n(i.amount)}`).join(' · ')}</div>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
