import { CheckCircle2, Rocket, Target } from 'lucide-react';
import { useFactoryView } from '../../api/queries';
import type { CostLine, ObjectivesResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner, Stat } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { LOCALE, tx } from '../../i18n';

const n = (v: number) => Math.round(v).toLocaleString(LOCALE);

function CostLines({ lines }: { lines: CostLine[] }) {
  if (lines.length === 0) return <p className="text-sm text-zinc-500">{tx('No cost listed.')}</p>;
  return (
    <ul className="space-y-3">
      {lines.map((l) => {
        const pct = l.total > 0 ? Math.min(100, (l.delivered / l.total) * 100) : 0;
        const done = l.remaining <= 0;
        return (
          <li key={l.className || l.name}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">{l.name}</span>
              <span className="tabular-nums text-zinc-400">{tx('{0} / {1} delivered', n(l.delivered), n(l.total))}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div className={`h-full rounded-full ${done ? 'bg-emerald-500' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
            </div>
            {!done && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs">
                <span className={l.ready ? 'text-emerald-300' : 'text-amber-300'}>{tx('{0} · {1} left to deliver', l.ready ? tx('In stock') : tx('{0} missing', n(Math.max(0, l.remaining - l.depot - l.containers))), n(l.remaining))}</span>
                <span className="text-zinc-500">{tx('depot {0} · containers {1}', n(l.depot), n(l.containers))}</span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function summary(lines: CostLine[]): string {
  const left = lines.filter((l) => l.remaining > 0);
  if (left.length === 0) return tx('Everything is delivered.');
  const missing = left.filter((l) => !l.ready);
  if (missing.length === 0) return tx('Everything is in stock: just drop it off.');
  return tx('To produce: {0}.', missing.map((l) => `${n(l.remaining - l.depot - l.containers)} ${l.name.toLowerCase()}`).join(', '));
}

export function ObjectivesView() {
  const q = useFactoryView<ObjectivesResponse>('objectives', 30_000);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  const d = q.data!;
  const [mDone, mTotal] = d.counts.milestones;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={<span className="inline-flex items-center gap-2"><Target className="size-4" />{' '}{tx('Current milestone at the HUB')}</span>}>
          {!d.hub && <EmptyState>{tx('No milestone selected at the HUB terminal.')}</EmptyState>}
          {d.hub && (
            <>
              <div className="mb-1 text-lg font-semibold">{d.hub.name}</div>
              <p className="mb-3 text-sm text-zinc-400">
                Tier {d.hub.tier} · {summary(d.hub.lines)}
                {!d.hub.shipDocked && tx(' Ship returns in {0}.', d.hub.shipReturn)}
              </p>
              <CostLines lines={d.hub.lines} />
            </>
          )}
        </Card>
        <Card title={<span className="inline-flex items-center gap-2"><Rocket className="size-4" />{' '}{tx('Space Elevator')}</span>}>
          {!d.elevator && <EmptyState>{tx('Space Elevator not built yet.')}</EmptyState>}
          {d.elevator?.fullyUpgraded && <p className="text-sm text-emerald-300">{tx('All phases are complete.')}</p>}
          {d.elevator && !d.elevator.fullyUpgraded && (
            <>
              <p className="mb-3 text-sm text-zinc-400">
                {d.elevator.upgradeReady ? tx('Phase ready to send: launch it from the elevator.') : summary(d.elevator.lines)}
              </p>
              <CostLines lines={d.elevator.lines} />
            </>
          )}
        </Card>
      </div>

      <Card title={tx('Progress')} actions={<span className="text-xs text-zinc-500">{tx('updated {0}', formatTime(d.at))}</span>}>
        <div className="mb-4 grid grid-cols-3 gap-3">
          <Stat label={tx('Milestones')} value={`${mDone} / ${mTotal}`} />
          <Stat label={tx('M.A.M. research')} value={`${d.counts.mam[0]} / ${d.counts.mam[1]}`} />
          <Stat label={tx('Alternate recipes')} value={`${d.counts.alternates[0]} / ${d.counts.alternates[1]}`} />
        </div>
        <ul className="space-y-2">
          {d.tiers.map((t) => (
            <li key={t.tier} className="flex items-center gap-3 text-sm">
              <span className="w-14 shrink-0 text-zinc-400">Tier {t.tier}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                <div className={`h-full rounded-full ${t.purchased === t.total ? 'bg-emerald-500' : 'bg-accent'}`} style={{ width: `${(t.purchased / Math.max(1, t.total)) * 100}%` }} />
              </div>
              <span className="w-12 shrink-0 text-right tabular-nums text-zinc-400">
                {t.purchased}/{t.total}
              </span>
              {t.purchased === t.total && <CheckCircle2 className="size-4 text-emerald-400" aria-label={tx('done')} />}
            </li>
          ))}
        </ul>
      </Card>

      {d.next.length > 0 && (
        <Card title={tx('Next available milestones')}>
          <div className="grid gap-4 md:grid-cols-2">
            {d.next.map((m) => (
              <div key={m.name} className="rounded-lg border border-zinc-800 p-3">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="font-medium">{m.name}</span>
                  <span className="text-xs text-zinc-500">Tier {m.tier}</span>
                </div>
                <CostLines lines={m.lines} />
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
