import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useFactoryView } from '../../api/queries';
import type { FactoryOverview, TodoItem, TodoResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Spinner } from '../../components/ui';
import { ActionRow, ActionSheet } from './actions';
import { tx } from '../../i18n';

const mw = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} GW` : `${Math.round(n)} MW`);

/** A · Cockpit : trois chiffres, les actions prioritaires, l'état des réseaux. Lisible d'un coup d'œil en jeu. */
export function NowView({ o }: { o: FactoryOverview }) {
  const todo = useFactoryView<TodoResponse>('todo', 15_000);
  const [open, setOpen] = useState<TodoItem | null>(null);
  const m = o.machines?.data;
  const circuits = (o.power?.data ?? []).filter((c) => c.capacity > 0 || c.consumed > 0 || c.fuseTriggered);
  const blown = circuits.filter((c) => c.fuseTriggered);
  const cap = circuits.reduce((n, c) => n + c.capacity, 0);
  const cons = circuits.reduce((n, c) => n + c.consumed, 0);
  const load = cap > 0 ? Math.round((cons / cap) * 100) : null;
  const online = (o.players?.data ?? []).filter((p) => p.online);
  const items = todo.data?.items ?? [];
  const top = items.slice(0, 4);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-zinc-900 p-3">
          <div className="text-2xl font-bold tabular-nums leading-tight">
            {m ? m.producing : '—'}
            <span className="text-base font-semibold text-zinc-500">/{m?.total ?? '—'}</span>
          </div>
          <div className="mt-1 text-xs text-zinc-400">{tx('active machines')}</div>
        </div>
        {blown.length > 0 ? (
          <div className="rounded-2xl border border-red-500/50 bg-red-500/10 p-3">
            <div className="text-xl font-bold leading-tight text-red-300">{tx('Blown')}</div>
            <div className="mt-1 text-xs text-red-300">{tx('grid {0}', blown.map((c) => c.groupId).join(', '))}</div>
          </div>
        ) : (
          <div className={`rounded-2xl p-3 ${load !== null && load >= 90 ? 'border border-amber-500/50 bg-amber-500/10' : 'bg-zinc-900'}`}>
            <div className={`text-2xl font-bold tabular-nums leading-tight ${load !== null && load >= 90 ? 'text-amber-300' : ''}`}>{load !== null ? `${load} %` : '—'}</div>
            <div className="mt-1 text-xs text-zinc-400">{tx('power used')}</div>
          </div>
        )}
        <div className="rounded-2xl bg-zinc-900 p-3">
          <div className="text-2xl font-bold tabular-nums leading-tight">{online.length}</div>
          <div className="mt-1 truncate text-xs text-zinc-400" title={online.map((p) => p.name).join(', ')}>
            {online.length ? online.map((p) => p.name).join(', ') : tx('online')}
          </div>
        </div>
      </div>

      <section aria-labelledby="todo-h" className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 id="todo-h" className="text-base font-semibold text-zinc-200">{tx('To do')}</h2>
          {items.length > 0 && <span className="text-sm text-zinc-500">{tx('{0} in total', items.length)}</span>}
        </div>
        {todo.isLoading && <Spinner />}
        {todo.error && <ErrorBanner error={todo.error} />}
        {todo.data && items.length === 0 && (
          <p className="flex items-center gap-2 rounded-2xl bg-emerald-500/10 p-4 font-semibold text-emerald-300">
            <CheckCircle2 className="size-5" aria-hidden />{' '}{tx('All clear')}</p>
        )}
        <ul className="space-y-2">
          {top.map((it) => (
            <ActionRow key={it.id} it={it} onOpen={setOpen} />
          ))}
        </ul>
        {items.length > top.length && (
          <Link to="/factory/todo" className="flex min-h-11 items-center justify-center text-sm font-semibold text-accent">{tx('Show the other {0}', items.length - top.length)}</Link>
        )}
      </section>

      {circuits.length > 0 && (
        <section aria-label={tx('Power grids')} className="space-y-3 rounded-2xl bg-zinc-900 p-4">
          {circuits.map((c) => {
            const pct = c.capacity > 0 ? Math.min(100, Math.round((c.consumed / c.capacity) * 100)) : 100;
            const bar = c.fuseTriggered ? 'bg-red-500' : pct >= 90 ? 'bg-amber-400' : 'bg-emerald-400';
            return (
              <div key={c.groupId} className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-zinc-400">{tx('Grid {0}', c.groupId)}</span>
                  {c.fuseTriggered ? (
                    <span className="font-semibold text-red-300">{tx('fuse blown')}</span>
                  ) : (
                    <span className="font-semibold tabular-nums">
                      {mw(c.consumed)} <span className="font-normal text-zinc-500">/ {mw(c.capacity)}</span>
                    </span>
                  )}
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                  <div className={`h-full rounded-full ${bar}`} style={{ width: `${c.fuseTriggered ? 100 : pct}%` }} />
                </div>
              </div>
            );
          })}
        </section>
      )}

      <ActionSheet it={open} onClose={() => setOpen(null)} />
    </div>
  );
}
