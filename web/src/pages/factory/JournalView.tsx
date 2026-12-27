import { AlertTriangle, Award, Bell, MessageSquare, Moon, Save, Server, Shield, UserRound, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useJournal } from '../../api/queries';
import type { JournalEvent, JournalKind } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Button, Card, EmptyState, Spinner } from '../../components/ui';
import { LOCALE, tx } from '../../i18n';

const FILTERS: { key: string; label: string; kinds: JournalKind[] }[] = [
  { key: 'all', label: tx('All'), kinds: [] },
  { key: 'player', label: tx('Players'), kinds: ['player'] },
  { key: 'progress', label: tx('Progress'), kinds: ['progress'] },
  { key: 'alert', label: tx('Alerts'), kinds: ['alert'] },
  { key: 'chat', label: 'Chat', kinds: ['chat'] },
  { key: 'save', label: tx('Saves'), kinds: ['save'] },
  { key: 'admin', label: 'Administration', kinds: ['admin', 'pause'] },
  { key: 'server', label: tx('Server'), kinds: ['server', 'session'] },
];

const ICON: Record<JournalKind, LucideIcon> = {
  server: Server,
  session: Server,
  player: UserRound,
  progress: Award,
  alert: AlertTriangle,
  chat: MessageSquare,
  save: Save,
  admin: Shield,
  pause: Moon,
};

const LEVEL: Record<JournalEvent['level'], string> = {
  info: 'text-zinc-400 bg-zinc-800',
  success: 'text-emerald-300 bg-emerald-500/15',
  warning: 'text-amber-300 bg-amber-500/15',
  critical: 'text-red-300 bg-red-500/15',
};

const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });

function dayLabel(t: number): string {
  const d = new Date(t);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return tx('Today');
  if (d.toDateString() === yesterday.toDateString()) return tx('Yesterday');
  const s = dayFmt.format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function JournalView() {
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(150);
  const f = FILTERS.find((x) => x.key === filter)!;
  const q = useJournal({ kinds: f.kinds, limit });
  const events = useMemo(() => q.data?.events ?? [], [q.data]);

  const days = useMemo(() => {
    const map = new Map<string, JournalEvent[]>();
    for (const e of events) {
      const k = dayLabel(e.at);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [events]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={tx('Filter the log')}>
        {FILTERS.map((x) => (
          <button
            key={x.key}
            onClick={() => {
              setFilter(x.key);
              setLimit(150);
            }}
            className={`rounded-full border px-3 py-1 text-sm ${filter === x.key ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-400 hover:text-zinc-100'}`}
          >
            {x.label}
          </button>
        ))}
      </div>

      {q.isLoading && <Spinner />}
      {q.error && <ErrorBanner error={q.error} />}
      {q.data && events.length === 0 && (
        <EmptyState>{tx('Nothing to tell yet: the log fills up as the game goes on (connections, milestones, alerts, saves…).')}</EmptyState>
      )}

      {days.map(([day, list]) => (
        <Card key={day} title={day}>
          <ol className="relative space-y-3 border-l border-zinc-800 pl-5">
            {list.map((e) => {
              const Icon = ICON[e.kind];
              return (
                <li key={e.id} className="relative">
                  <span className={`absolute -left-[31px] top-0.5 flex size-5 items-center justify-center rounded-full ${LEVEL[e.level]}`}>
                    <Icon className="size-3" aria-hidden="true" />
                  </span>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-xs tabular-nums text-zinc-500">{timeFmt.format(e.at)}</span>
                    {e.kind === 'chat' && e.actor && <span className="text-sm font-medium text-accent">{e.actor} :</span>}
                    <span className={`text-sm ${e.kind === 'chat' ? 'text-zinc-200' : 'font-medium text-zinc-100'}`}>{e.title}</span>
                    {e.kind !== 'chat' && e.actor && <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-400">{tx('by {0}', e.actor)}</span>}
                  </div>
                  {e.detail && <div className="mt-0.5 break-words text-xs text-zinc-500">{e.detail}</div>}
                </li>
              );
            })}
          </ol>
        </Card>
      ))}

      {events.length >= limit && (
        <div className="text-center">
          <Button variant="ghost" onClick={() => setLimit(limit + 150)} loading={q.isFetching}>
            <Bell className="size-4" />{' '}{tx('Older')}</Button>
        </div>
      )}
    </div>
  );
}
