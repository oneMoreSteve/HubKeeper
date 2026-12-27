import { HeartPulse, Skull } from 'lucide-react';
import { useFactoryView } from '../../api/queries';
import type { PlayerCard, PlayersResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner } from '../../components/ui';
import { useMe } from '../../hooks/useMe';
import { LOCALE, tx } from '../../i18n';

/** « 2 h 05 », « 45 min », « — ». */
export function duration(min: number | null): string {
  if (min === null) return '—';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return tx('just now');
  if (m < 60) return tx('{0} min ago', m);
  if (m < 48 * 60) return tx('{0} h ago', Math.round(m / 60));
  return tx('{0} d ago', Math.round(m / 1440));
};
const day = (t: number) => new Date(t).toLocaleString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function HealthBar({ p }: { p: Pick<PlayerCard, 'hp' | 'dead' | 'online'> }) {
  const hp = Math.max(0, Math.min(100, p.hp));
  if (p.online && p.dead)
    return (
      <span className="map-blink inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-1 text-sm font-semibold text-red-300">
        <Skull className="size-4" aria-hidden />{' '}{tx('Dead, waiting to respawn')}</span>
    );
  return (
    <div className="flex items-center gap-2" aria-label={tx('Health {0} out of 100', hp)}>
      <HeartPulse className={`size-4 shrink-0 ${hp < 30 ? 'text-red-400' : hp < 70 ? 'text-amber-300' : 'text-emerald-400'}`} aria-hidden />
      <div className="h-2 w-28 overflow-hidden rounded-full bg-zinc-800">
        <div className={`h-full rounded-full ${hp < 30 ? 'bg-red-500' : hp < 70 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${hp}%` }} />
      </div>
      <span className="text-sm tabular-nums text-zinc-300">{tx('{0} HP', hp)}</span>
    </div>
  );
}

/** Joueurs : qui est là, en quel état, depuis quand, et combien ils ont joué. */
export function PlayersView() {
  const q = useFactoryView<PlayersResponse>('players', 15_000);
  const me = useMe();
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  const list = q.data?.players ?? [];
  if (!list.length) return <EmptyState>{tx('No player seen yet.')}</EmptyState>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {list.map((p) => (
        <Card key={p.name} title={
          <span className="inline-flex items-center gap-2">
            <span className={`size-2.5 rounded-full ${p.online ? 'bg-emerald-400' : 'bg-zinc-600'}`} aria-hidden />
            {p.name}
            {me?.playerName === p.name && <span className="text-sm font-normal text-zinc-500">{tx('(you)')}</span>}
          </span>
        }>
          <div className="space-y-3">
            {p.online ? <HealthBar p={p} /> : <p className="text-sm text-zinc-400">{tx('Offline{0}', p.lastSeen ? tx(' · seen {0}', ago(p.lastSeen)) : '')}</p>}
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-zinc-950/60 p-2">
                <dt className="text-xs text-zinc-500">{p.online ? tx('Playing for') : tx('Today')}</dt>
                <dd className="font-semibold tabular-nums">{p.online ? (p.since ? duration(Math.round((Date.now() - p.since) / 60_000)) : '—') : duration(p.todayMin)}</dd>
              </div>
              <div className="rounded-xl bg-zinc-950/60 p-2">
                <dt className="text-xs text-zinc-500">{p.online ? tx('Today') : tx('7 days')}</dt>
                <dd className="font-semibold tabular-nums">{p.online ? duration(p.todayMin) : duration(p.weekMin)}</dd>
              </div>
              <div className="rounded-xl bg-zinc-950/60 p-2">
                <dt className="text-xs text-zinc-500">{tx('Deaths (7 d)')}</dt>
                <dd className="font-semibold tabular-nums">{p.deaths7d}</dd>
              </div>
            </dl>
            {p.sessions.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer select-none text-zinc-400">{tx('Latest sessions')}</summary>
                <ul className="mt-2 divide-y divide-zinc-800">
                  {p.sessions.map((s, i) => (
                    <li key={i} className="flex justify-between gap-3 py-1.5">
                      <span className="text-zinc-300">{s.start ? day(s.start) : tx('start not recorded')}</span>
                      <span className="tabular-nums text-zinc-400">{s.end === null ? (p.online && i === 0 ? tx('in progress') : '?') : duration(s.minutes)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}
