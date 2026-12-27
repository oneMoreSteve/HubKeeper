import { CheckCircle2, Rocket, Target } from 'lucide-react';
import { useFactoryView } from '../../api/queries';
import type { CostLine, ObjectivesResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner, Stat } from '../../components/ui';
import { formatTime } from '../../lib/format';

const n = (v: number) => Math.round(v).toLocaleString('fr-FR');

function CostLines({ lines }: { lines: CostLine[] }) {
  if (lines.length === 0) return <p className="text-sm text-zinc-500">Aucun coût renseigné.</p>;
  return (
    <ul className="space-y-3">
      {lines.map((l) => {
        const pct = l.total > 0 ? Math.min(100, (l.delivered / l.total) * 100) : 0;
        const done = l.remaining <= 0;
        return (
          <li key={l.className || l.name}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">{l.name}</span>
              <span className="tabular-nums text-zinc-400">
                {n(l.delivered)} / {n(l.total)} livrés
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div className={`h-full rounded-full ${done ? 'bg-emerald-500' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
            </div>
            {!done && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs">
                <span className={l.ready ? 'text-emerald-300' : 'text-amber-300'}>
                  {l.ready ? 'En stock' : `Il manque ${n(Math.max(0, l.remaining - l.depot - l.containers))}`} · reste à livrer {n(l.remaining)}
                </span>
                <span className="text-zinc-500">
                  dépôt {n(l.depot)} · conteneurs {n(l.containers)}
                </span>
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
  if (left.length === 0) return 'Tout est livré.';
  const missing = left.filter((l) => !l.ready);
  if (missing.length === 0) return 'Tout est en stock : il reste à le déposer.';
  return `À produire : ${missing.map((l) => `${n(l.remaining - l.depot - l.containers)} ${l.name.toLowerCase()}`).join(', ')}.`;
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
        <Card title={<span className="inline-flex items-center gap-2"><Target className="size-4" /> Palier en cours au HUB</span>}>
          {!d.hub && <EmptyState>Aucun palier sélectionné au terminal du HUB.</EmptyState>}
          {d.hub && (
            <>
              <div className="mb-1 text-lg font-semibold">{d.hub.name}</div>
              <p className="mb-3 text-sm text-zinc-400">
                Tier {d.hub.tier} · {summary(d.hub.lines)}
                {!d.hub.shipDocked && ` Navette de retour dans ${d.hub.shipReturn}.`}
              </p>
              <CostLines lines={d.hub.lines} />
            </>
          )}
        </Card>
        <Card title={<span className="inline-flex items-center gap-2"><Rocket className="size-4" /> Ascenseur spatial</span>}>
          {!d.elevator && <EmptyState>Ascenseur spatial pas encore construit.</EmptyState>}
          {d.elevator?.fullyUpgraded && <p className="text-sm text-emerald-300">Toutes les phases sont terminées.</p>}
          {d.elevator && !d.elevator.fullyUpgraded && (
            <>
              <p className="mb-3 text-sm text-zinc-400">
                {d.elevator.upgradeReady ? 'Phase prête à être envoyée : lancez-la depuis l’ascenseur.' : summary(d.elevator.lines)}
              </p>
              <CostLines lines={d.elevator.lines} />
            </>
          )}
        </Card>
      </div>

      <Card title="Progression" actions={<span className="text-xs text-zinc-500">relevé {formatTime(d.at)}</span>}>
        <div className="mb-4 grid grid-cols-3 gap-3">
          <Stat label="Paliers" value={`${mDone} / ${mTotal}`} />
          <Stat label="Recherches M.A.M." value={`${d.counts.mam[0]} / ${d.counts.mam[1]}`} />
          <Stat label="Recettes alternatives" value={`${d.counts.alternates[0]} / ${d.counts.alternates[1]}`} />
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
              {t.purchased === t.total && <CheckCircle2 className="size-4 text-emerald-400" aria-label="terminé" />}
            </li>
          ))}
        </ul>
      </Card>

      {d.next.length > 0 && (
        <Card title="Prochains paliers disponibles">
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
