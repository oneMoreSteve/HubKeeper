import { AlertTriangle, CheckCircle2, Plane, TrainFront, Truck } from 'lucide-react';
import { useFactoryView } from '../../api/queries';
import type { LogisticsResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { tr, tx } from '../../i18n';

function IssueTag({ issue }: { issue: { level: 'warning' | 'critical'; message: string } | null }) {
  if (!issue) return null;
  return <span className={`rounded px-1.5 py-0.5 text-xs ${issue.level === 'critical' ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'}`}>{issue.message}</span>;
}

export function LogisticsView() {
  const q = useFactoryView<LogisticsResponse>('logistics', 20_000);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  const d = q.data!;
  const nothing = d.trains.length + d.droneStations.length + d.vehicles.length === 0;

  return (
    <div className="space-y-4">
      <Card title={tx('Network status')} actions={<span className="text-xs text-zinc-500">{tx('updated {0}', formatTime(d.at))}</span>}>
        {nothing && <EmptyState>{tx('No trains, drones or automated vehicles yet.')}</EmptyState>}
        {!nothing && d.issues.length === 0 && (
          <p className="flex items-center gap-2 text-sm text-emerald-300">
            <CheckCircle2 className="size-4" />{' '}{tx('Nothing is stuck: trains, drones and vehicles are moving.')}</p>
        )}
        <ul className="space-y-1.5">
          {d.issues.map((i, k) => (
            <li key={k} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${i.level === 'critical' ? 'border-red-500/40 bg-red-950/40 text-red-100' : 'border-amber-500/40 bg-amber-950/30 text-amber-100'}`}>
              <AlertTriangle className="size-4 shrink-0" />
              <span className="font-medium">{i.name}</span> · {i.message}
            </li>
          ))}
        </ul>
      </Card>

      {d.trains.length > 0 && (
        <Card title={<span className="inline-flex items-center gap-2"><TrainFront className="size-4" /> Trains ({d.trains.length})</span>}>
          <ul className="divide-y divide-zinc-800">
            {d.trains.map((t) => (
              <li key={t.id} className="py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    {t.name} <IssueTag issue={t.issue} />
                  </span>
                  <span className="tabular-nums text-zinc-400">{tx('{0} · to {1}', t.docked ? tx('docked') : `${t.speed} km/h`, t.nextStation || '—')}</span>
                </div>
                {t.timetable.length > 0 && (
                  <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                    {t.timetable.map((s, i) => (
                      <span key={`${s}-${i}`} className={`rounded px-1.5 py-0.5 ${i === t.stopIndex ? 'bg-accent/20 text-accent' : 'bg-zinc-800 text-zinc-400'}`}>
                        {s}
                      </span>
                    ))}
                  </div>
                )}
                {t.payload !== null && (
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-zinc-500">
                    {tx('loading')}
                    <span className="h-1.5 w-32 overflow-hidden rounded-full bg-zinc-800">
                      <span className="block h-full rounded-full bg-sky-500" style={{ width: `${t.payload}%` }} />
                    </span>
                    {t.payload} %
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {d.droneStations.length > 0 && (
          <Card title={<span className="inline-flex items-center gap-2"><Plane className="size-4" /> Drones</span>}>
            <ul className="divide-y divide-zinc-800">
              {d.droneStations.map((s) => (
                <li key={s.id} className="py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium">
                      {s.name} <IssueTag issue={s.issue} />
                    </span>
                    <span className="text-zinc-400">{tr(s.status)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {s.paired ? tx('to {0}', s.paired) : tx('not paired')}
                    {s.roundTrip && tx(' · round trip {0}', s.roundTrip)}
                    {s.outRate > 0 && tx(' · {0} /min sent', s.outRate)}
                    {tx(' · fuel: {0}', s.fuel ? `${s.fuel.amount} ${s.fuel.name}` : tx('none'))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {d.vehicles.length > 0 && (
          <Card title={<span className="inline-flex items-center gap-2"><Truck className="size-4" />{' '}{tx('Vehicles')}</span>}>
            <ul className="divide-y divide-zinc-800">
              {d.vehicles.map((v) => (
                <li key={v.id} className="py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium">
                      {tr(v.kind)} <IssueTag issue={v.issue} />
                    </span>
                    <span className="tabular-nums text-zinc-400">{v.driver ? tx('driven by {0}', v.driver) : v.autopilot ? `${v.speed} km/h` : tx('parked')}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {v.path || tx('no recorded route')}
                    {v.nextStop && tx(' · next stop {0}', v.nextStop)}
                    {tx(' · fuel: {0}', v.fuel ? `${v.fuel.amount} ${v.fuel.name}` : tx('none'))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {(d.trainStations.length > 0 || d.truckStations.length > 0) && (
        <Card title={tx('Stations')}>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {d.trainStations.map((s) => (
              <li key={s.id} className="flex justify-between gap-2 rounded-lg bg-zinc-950/40 px-3 py-2">
                <span className="flex items-center gap-2"><TrainFront className="size-3.5 text-zinc-500" /> {s.name}</span>
                <span className="text-xs text-zinc-400">{tx('{0} platform(s)', s.platforms)}{s.transferRate > 0 ? ` · ${s.transferRate} /s` : ''}</span>
              </li>
            ))}
            {d.truckStations.map((s) => (
              <li key={s.id} className="flex justify-between gap-2 rounded-lg bg-zinc-950/40 px-3 py-2">
                <span className="flex items-center gap-2"><Truck className="size-3.5 text-zinc-500" /> {s.name}</span>
                <span className="text-xs text-zinc-400">{tr(s.status || '—')}{s.docked ? tx(' · {0} docked', s.docked) : ''}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
