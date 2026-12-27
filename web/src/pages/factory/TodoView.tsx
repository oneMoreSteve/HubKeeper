import { CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useFactoryView } from '../../api/queries';
import type { TodoItem, TodoPriority, TodoResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, Spinner } from '../../components/ui';
import { ActionRow, ActionSheet, PRIO } from './actions';
import { tx } from '../../i18n';

export { mapLink } from './actions';

type Filter = 'all' | 'urgent' | 'important' | 'later';
const GROUP: Record<TodoPriority, Exclude<Filter, 'all'>> = { critical: 'urgent', high: 'important', medium: 'later', low: 'later' };
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: tx('All') },
  { key: 'urgent', label: 'Urgent' },
  { key: 'important', label: 'Important' },
  { key: 'later', label: tx('Later') },
];

/** B · Fil d'actions : une seule liste triée, filtrable, détail au toucher. */
export function TodoView() {
  const q = useFactoryView<TodoResponse>('todo', 15_000);
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: items.length, urgent: 0, important: 0, later: 0 };
    for (const i of items) c[GROUP[i.priority]]++;
    return c;
  }, [items]);
  const shown = filter === 'all' ? items : items.filter((i) => GROUP[i.priority] === filter);
  const idx = shown.findIndex((i) => i.id === openId);
  const open = idx >= 0 ? shown[idx]! : null;

  return (
    <div className="space-y-3">
      {q.isLoading && <Spinner />}
      {q.error && <ErrorBanner error={q.error} />}
      {q.data && items.length === 0 && (
        <p className="flex items-center gap-2 rounded-2xl bg-emerald-500/10 p-4 font-semibold text-emerald-300">
          <CheckCircle2 className="size-5" aria-hidden />{' '}{tx('All clear')}</p>
      )}
      {items.length > 0 && (
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label={tx('Filter by priority')}>
          <div className="flex w-max gap-2">
            {FILTERS.filter((f) => f.key === 'all' || counts[f.key] > 0).map((f) => {
              const on = filter === f.key;
              const tone = f.key === 'urgent' ? PRIO.critical.chip : f.key === 'important' ? PRIO.high.chip : 'border-zinc-700 text-zinc-200';
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(f.key)}
                  className={`min-h-10 whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${on ? tone + ' ring-2 ring-accent/60' : 'border-zinc-800 text-zinc-400'}`}
                >
                  {f.label} · {counts[f.key]}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <ul className="space-y-2">
        {shown.map((it) => (
          <ActionRow key={it.id} it={it} onOpen={(x) => setOpenId(x.id)} sub />
        ))}
      </ul>
      <ActionSheet
        it={open}
        onClose={() => setOpenId(null)}
        onNext={shown.length > 1 ? () => setOpenId(shown[(idx + 1) % shown.length]!.id) : undefined}
        position={open ? `${idx + 1} / ${shown.length}` : undefined}
      />
    </div>
  );
}

/** Résumé pour le tableau de bord : les 3 premières actions. */
export function TodoSummaryCard() {
  const q = useFactoryView<TodoResponse>('todo', 30_000);
  const [open, setOpen] = useState<TodoItem | null>(null);
  if (q.error || !q.data) return null;
  const items = q.data.items;
  return (
    <Card
      title={tx('To do in game')}
      actions={
        <Link to="/factory/todo" className="text-sm font-semibold text-accent hover:underline">{tx('Show all{0}', items.length ? ` (${items.length})` : '')}</Link>
      }
    >
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
          <CheckCircle2 className="size-4" aria-hidden />{' '}{tx('All clear')}</p>
      ) : (
        <ul className="space-y-2">
          {items.slice(0, 3).map((it) => (
            <ActionRow key={it.id} it={it} onOpen={setOpen} />
          ))}
        </ul>
      )}
      <ActionSheet it={open} onClose={() => setOpen(null)} />
    </Card>
  );
}
