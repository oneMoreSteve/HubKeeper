import { useMemo, useState } from 'react';
import { useFactoryMachines } from '../../api/queries';
import type { MachineView } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Card, EmptyState, Spinner } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { PROBLEM_TEXT, TILE_CLASS, TILE_LABEL, machineKind, tileStatus, type TileStatus } from './machineStatus';
import { tx } from '../../i18n';

type GroupBy = 'recipe' | 'kind' | 'status';
const ORDER: TileStatus[] = ['stopped', 'no_power', 'slow', 'paused', 'unconfigured', 'ok'];

export function WallView() {
  const q = useFactoryMachines(true);
  const [groupBy, setGroupBy] = useState<GroupBy>('recipe');
  const [selected, setSelected] = useState<MachineView | null>(null);
  const list = useMemo(() => q.data?.machines ?? [], [q.data]);

  const counts = useMemo(() => {
    const c: Partial<Record<TileStatus, number>> = {};
    for (const m of list) c[tileStatus(m)] = (c[tileStatus(m)] ?? 0) + 1;
    return c;
  }, [list]);

  const groups = useMemo(() => {
    const key = (m: MachineView) => (groupBy === 'recipe' ? m.recipe || tx('No recipe') : groupBy === 'kind' ? machineKind(m) : TILE_LABEL[tileStatus(m)]);
    const map = new Map<string, MachineView[]>();
    for (const m of list) map.set(key(m), [...(map.get(key(m)) ?? []), m]);
    const score = (ms: MachineView[]) => ms.filter((m) => tileStatus(m) !== 'ok').length / ms.length;
    return [...map.entries()]
      .map(([k, ms]) => [k, [...ms].sort((a, b) => ORDER.indexOf(tileStatus(a)) - ORDER.indexOf(tileStatus(b)))] as const)
      .sort((a, b) => (groupBy === 'status' ? ORDER.indexOf(tileStatus(a[1][0]!)) - ORDER.indexOf(tileStatus(b[1][0]!)) : score(b[1]) - score(a[1]) || a[0].localeCompare(b[0])));
  }, [list, groupBy]);

  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  if (list.length === 0) return <EmptyState>{tx('No machine data yet (up to 1 min after startup).')}</EmptyState>;

  const ok = counts.ok ?? 0;
  return (
    <div className="space-y-4">
      <Card
        title={tx('{0} / {1} machines producing', ok, list.length)}
        actions={
          <div className="flex gap-1 text-xs" role="group" aria-label={tx('Group by')}>
            {(
              [
                ['recipe', tx('Recipe')],
                ['kind', 'Type'],
                ['status', tx('Status')],
              ] as const
            ).map(([k, l]) => (
              <button key={k} onClick={() => setGroupBy(k)} className={`rounded-full border px-2.5 py-1 ${groupBy === k ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-400'}`}>
                {l}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
          {ORDER.map((s) =>
            counts[s] ? (
              <span key={s} className="inline-flex items-center gap-1.5">
                <span className={`inline-block size-3 rounded-sm ${TILE_CLASS[s]}`} /> {TILE_LABEL[s]} · {counts[s]}
              </span>
            ) : null,
          )}
          <span className="ml-auto text-zinc-600">{tx('updated {0}', formatTime(q.data?.at ?? null))}</span>
        </div>
        <div className="space-y-4">
          {groups.map(([name, ms]) => (
            <div key={name}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{name}</span>
                <span className="text-xs text-zinc-500">
                  {ms.filter((m) => tileStatus(m) === 'ok').length}/{ms.length}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {ms.map((m) => {
                  const st = tileStatus(m);
                  const label = `${machineKind(m)} · ${m.recipe || tx('no recipe')} · ${TILE_LABEL[st]}${m.problems.length ? ` (${m.problems.map((p) => PROBLEM_TEXT[p]).join(', ')})` : ''} · ${m.efficiency} %`;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setSelected(selected?.id === m.id ? null : m)}
                      title={label}
                      aria-label={label}
                      className={`size-5 rounded-[3px] transition hover:scale-125 sm:size-4 ${TILE_CLASS[st]} ${selected?.id === m.id ? 'outline outline-2 outline-offset-1 outline-zinc-100' : ''}`}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {selected && (
        <Card title={`${machineKind(selected)} — ${selected.recipe || tx('no recipe')}`}>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-zinc-500">{tx('Status')}</dt>
              <dd>{TILE_LABEL[tileStatus(selected)]}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">{tx('Efficiency')}</dt>
              <dd className="tabular-nums">{selected.efficiency} %</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">{tx('Speed')}</dt>
              <dd className="tabular-nums">{selected.speed} %</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">{tx('Grid')}</dt>
              <dd>{selected.circuitGroupId >= 0 ? selected.circuitGroupId : tx('not connected')}</dd>
            </div>
          </dl>
          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <div className="mb-1 text-zinc-500">{tx('Inputs')}</div>
              {selected.inputs.length === 0 && <div className="text-zinc-600">—</div>}
              {selected.inputs.map((i) => (
                <div key={i.name} className="flex justify-between gap-2">
                  <span>{i.name}</span>
                  <span className="tabular-nums text-zinc-400">
                    stock {i.amount} · {i.consumedPerMin.toFixed(1)}/{i.maxPerMin.toFixed(0)} /min
                  </span>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1 text-zinc-500">{tx('Outputs')}</div>
              {selected.outputs.map((o) => (
                <div key={o.name} className="flex justify-between gap-2">
                  <span>{o.name}</span>
                  <span className="tabular-nums text-zinc-400">
                    {o.amount}
                    {o.max ? `/${o.max}` : ''} · {o.producedPerMin.toFixed(1)}/{o.maxPerMin.toFixed(0)} /min
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
