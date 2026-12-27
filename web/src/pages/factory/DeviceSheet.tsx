import { Pause, Play, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, describeError } from '../../api/client';
import { useFactoryMachines, useFactoryOverview, useFactoryView, useSetMachineEnabled } from '../../api/queries';
import type { MachineProblem, MapKind, MapPoint, MapState, StocksResponse } from '../../api/types';
import { useToast } from '../../components/Toasts';
import { useConfirm } from '../../hooks/useConfirm';
import { useIsAdmin } from '../../hooks/useMe';
import { useMyPlayer } from '../../hooks/useMyPlayer';
import { faultOf } from '../../lib/faults';
import { Bearing } from './actions';
import { HealthBar } from './PlayersView';
import { Link } from 'react-router';
import { LOCALE, tx } from '../../i18n';

const KIND: Record<MapKind, string> = {
  machine: 'Machine',
  generator: tx('Generator'),
  extractor: 'Extraction',
  storage: tx('Container'),
  train: 'Train',
  station: tx('Station'),
  vehicle: tx('Vehicle'),
  drone: tx('Drone port'),
  player: tx('Player'),
  hub: tx('Marker'),
  node: tx('Resource node'),
};
const STATE: Record<MapState, { label: string; cls: string }> = {
  ok: { label: tx('Running#2'), cls: 'bg-emerald-500/15 text-emerald-300' },
  warn: { label: tx('Needs attention'), cls: 'bg-amber-500/15 text-amber-300' },
  bad: { label: tx('Stopped'), cls: 'bg-red-500/15 text-red-300' },
  idle: { label: tx('Idle'), cls: 'bg-zinc-800 text-zinc-300' },
  info: { label: '', cls: '' },
};
const PROBLEM: Record<MachineProblem, string> = {
  no_input: tx('Missing ingredient'),
  output_full: tx('Output full'),
  no_power: tx('No power'),
  paused: tx('Paused'),
  unconfigured: tx('No recipe'),
  slow: tx('Underfed#2'),
};
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString(LOCALE);

function Row({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-zinc-400">{label}</span>
      <span className={`text-right font-semibold tabular-nums ${tone}`}>{value}</span>
    </div>
  );
}

function Flow({ title, rows }: { title: string; rows: { name: string; amount: number; max: number; rate: number; maxRate: number }[] }) {
  if (!rows.length) return null;
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</div>
      <ul className="divide-y divide-zinc-800 rounded-xl bg-zinc-950/60 px-3">
        {rows.map((r) => (
          <li key={r.name} className="flex items-baseline justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate">{r.name}</span>
            <span className="shrink-0 tabular-nums">
              <span className={r.amount <= 0 && title === tx('Inputs') ? 'font-semibold text-red-300' : r.max > 0 && r.amount >= r.max && title === tx('Outputs') ? 'font-semibold text-amber-300' : 'font-semibold'}>
                {r.amount}
                {r.max > 0 ? `/${r.max}` : ''}
              </span>
              <span className="text-zinc-500"> · {n1(r.rate)}/{n1(r.maxRate)} /min</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Fiche de l'appareil touché sur la carte : état, recette, flux, énergie, actions. */
export function DeviceSheet({ point, onClose }: { point: MapPoint | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const isAdmin = useIsAdmin();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const machines = useFactoryMachines(point?.k === 'machine');
  const overview = useFactoryOverview();
  const stocks = useFactoryView<StocksResponse>('stocks', 60_000, point?.k === 'storage');
  const setEnabled = useSetMachineEnabled();
  const player = useMyPlayer();
  const icons = useQuery({ queryKey: ['game-icons'], queryFn: () => api<{ available: boolean; icons: string[] }>('/api/factory/icons'), staleTime: Infinity, enabled: Boolean(point) });
  const iconSet = new Set(icons.data?.icons ?? []);

  useEffect(() => {
    if (!point) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [point, onClose]);
  if (!point) return null;

  const m = point.k === 'machine' ? machines.data?.machines.find((x) => x.id === point.id) : undefined;
  const g = point.k === 'generator' ? overview.data?.generators?.data.find((x) => x.id === point.id) : undefined;
  const c = point.k === 'storage' ? stocks.data?.containers.find((x) => x.id === point.id) : undefined;
  const st = STATE[point.s];
  const missing = m ? m.inputs.filter((i) => point.q?.includes(i.name)) : [];
  const fault = faultOf(point);

  async function toggle() {
    if (!m) return;
    const resume = m.isPaused;
    const ok = await confirm({
      title: resume ? tx('Resume the machine?') : tx('Pause the machine?'),
      message: `${m.name} — ${m.recipe || m.product}`,
      confirmLabel: resume ? tx('Resume#2') : tx('Pause'),
      danger: !resume,
    });
    if (!ok) return;
    try {
      await setEnabled.mutateAsync({ id: m.id, enabled: resume });
      toast.success(resume ? tx('Machine resumed') : tx('Machine paused'));
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/50 md:items-end md:justify-start md:bg-transparent md:p-6 md:pt-24" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={point.n}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[75vh] w-full space-y-4 overflow-y-auto rounded-t-3xl border-t border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:max-h-[80vh] md:max-w-sm md:rounded-3xl md:border md:shadow-2xl"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-zinc-700 md:hidden" aria-hidden />
        <div className="flex items-start gap-3">
          {point.c && (point.k === 'node' || point.k === 'extractor') && (
            <img src={`/api/factory/icons/${point.c}`} alt="" className="size-12 shrink-0 rounded-xl bg-zinc-950 p-1" onError={(e) => (e.currentTarget.style.display = 'none')} />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{KIND[point.k]}</div>
            <h2 className="text-lg font-bold leading-snug">{point.n}</h2>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {st.label && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${st.cls}`}>{st.label}</span>}
              {m?.problems.filter((p) => p !== 'paused').map((p) => (
                <span key={p} className="rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-200">{PROBLEM[p]}</span>
              ))}
            </div>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={tx('Close')} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
            <X className="size-5" />
          </button>
        </div>

        {m && m.problems.includes('no_input') && !m.isPaused && (
          <div role="status" className="flex items-center gap-3 rounded-xl border border-red-500/50 bg-red-500/10 p-3">
            <div className="flex shrink-0 -space-x-2">
              {missing.map((i) =>
                i.className && iconSet.has(i.className) ? (
                  <img key={i.name} src={`/api/factory/icons/${i.className}`} alt="" className="size-10 rounded-lg bg-zinc-950 p-0.5 ring-2 ring-red-500/60" />
                ) : null,
              )}
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-red-200">{tx('Stopped: missing {0}', missing.map((i) => i.name).join(', ') || tx('an ingredient'))}</div>
              <div className="text-xs text-red-200/80">{tx('Check the miner or conveyor feeding it.')}</div>
            </div>
          </div>
        )}
        {fault === 'no_power' && (
          <div role="status" className="rounded-xl border border-red-500/50 bg-red-500/10 p-3">
            <div className="font-semibold text-red-200">{tx('No power{0}', point.g !== undefined && point.g >= 0 ? tx(' — grid {0}', point.g) : '')}</div>
            <div className="text-xs text-red-200/80">{point.fz ? tx('The grid’s fuse is blown: reset it in game.') : point.g === undefined || point.g < 0 ? tx('No cable connects it to a grid.') : tx('The grid no longer produces anything: check its generators and their fuel.')}</div>
          </div>
        )}
        {fault === 'slow' && (
          <div role="status" className="rounded-xl border border-orange-500/50 bg-orange-500/10 p-3">
            <div className="font-semibold text-orange-200">{tx('Underfed: running at {0} %', point.e ?? 0)}</div>
            <div className="text-xs text-orange-200/80">{point.q?.length ? tx(point.q.length > 1 ? '{0}: arriving too slowly.#2' : '{0}: arriving too slowly.', point.q.join(', ')) : tx('An ingredient arrives too slowly.')}</div>
          </div>
        )}
        {fault === 'output_full' && (
          <div role="status" className="rounded-xl border border-blue-500/50 bg-blue-500/10 p-3">
            <div className="font-semibold text-blue-200">{tx('Output full')}</div>
            <div className="text-xs text-blue-200/80">{tx('Its output is not cleared fast enough. Nothing to do if the storage downstream is full on purpose.')}</div>
          </div>
        )}
        {g && g.type !== 'geothermal' && g.fuelAmount <= 0 && !g.isPaused && (
          <div role="status" className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 font-semibold text-red-200">{tx('Empty: out of fuel. Refuel it or automate its supply.')}</div>
        )}
        {m && (
          <>
            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-semibold">{m.recipe || tx('No recipe')}</span>
                <span className="font-bold tabular-nums">{m.efficiency} %</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
                <div className={`h-full rounded-full ${m.efficiency >= 90 ? 'bg-emerald-400' : m.efficiency >= 50 ? 'bg-amber-400' : 'bg-red-500'}`} style={{ width: `${Math.min(100, m.efficiency)}%` }} />
              </div>
            </div>
            <Flow title={tx('Inputs')} rows={m.inputs.map((i) => ({ name: i.name, amount: i.amount, max: i.max, rate: i.consumedPerMin, maxRate: i.maxPerMin }))} />
            <Flow title={tx('Outputs')} rows={m.outputs.map((o) => ({ name: o.name, amount: o.amount, max: o.max, rate: o.producedPerMin, maxRate: o.maxPerMin }))} />
            <div className="divide-y divide-zinc-800">
              <Row label={tx('Consumption')} value={`${n1(m.powerConsumed)} MW`} />
              <Row label={tx('Grid')} value={String(m.circuitGroupId)} />
              {m.speed !== 100 && <Row label={tx('Rate')} value={`${m.speed} %`} />}
              {(m.powerShards > 0 || m.somersloops > 0) && <Row label={tx('Upgrades')} value={[m.powerShards ? tx('{0} power shard(s)', m.powerShards) : '', m.somersloops ? `${m.somersloops} somersloop` : ''].filter(Boolean).join(' · ')} />}
            </div>
            {isAdmin && m.isConfigured && (
              <button type="button" onClick={() => void toggle()} disabled={setEnabled.isPending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 font-semibold hover:bg-zinc-800">
                {m.isPaused ? <><Play className="size-5" aria-hidden />{' '}{tx('Resume#2')}</> : <><Pause className="size-5" aria-hidden />{' '}{tx('Pause')}</>}
              </button>
            )}
          </>
        )}
        {point.k === 'machine' && !m && machines.isLoading && <p className="text-sm text-zinc-400">{tx('Loading…')}</p>}

        {g && (
          <div className="divide-y divide-zinc-800">
            <Row label="Production" value={`${n1(g.producing)} / ${n1(g.capacity)} MW`} />
            {g.type !== 'geothermal' && <Row label={tx('Fuel')} value={`${g.fuelAmount}${g.fuelName ? ` ${g.fuelName}` : ''}`} tone={g.fuelAmount <= 0 ? 'text-red-300' : ''} />}
            {g.supplementPercent !== null && <Row label={tx('Water')} value={`${Math.round(g.supplementPercent)} %`} />}
            <Row label={tx('Grid')} value={String(g.circuitId)} />
            {g.isPaused && <Row label={tx('Status')} value={tx('Paused')} />}
          </div>
        )}

        {c && (
          <div className="space-y-2">
            <Row label={tx('Fill level')} value={tx('{0} / {1} slots', c.slotsUsed, c.slots)} tone={c.fill >= 90 ? 'text-amber-300' : ''} />
            {c.items.length > 0 && (
              <ul className="divide-y divide-zinc-800 rounded-xl bg-zinc-950/60 px-3">
                {c.items.slice(0, 12).map((i) => (
                  <li key={i.name} className="flex justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{i.name}</span>
                    <span className="font-semibold tabular-nums">{i.amount.toLocaleString(LOCALE)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {point.k === 'player' && (() => {
          const pv = overview.data?.players?.data.find((x) => x.name === point.n);
          return (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {pv ? <HealthBar p={{ hp: Math.round(pv.hp), dead: Boolean(pv.dead), online: pv.online }} /> : null}
              <Link to="/factory/players" className="text-sm font-semibold text-accent hover:underline">{tx('Player details')}</Link>
            </div>
          );
        })()}
        {!m && !g && !c && point.k !== 'player' && point.d && <p className="text-[0.9375rem] text-zinc-300">{point.d}</p>}
        {player && point.k !== 'player' && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-accent/10 px-3 py-2 text-sm">
            <span className="text-zinc-300">{tx('From {0}', player.name)}</span>
            <Bearing it={{ location: { x: point.x, y: point.y }, bearing: null, distanceM: null }} />
          </div>
        )}
        <div className="text-xs text-zinc-500">
          x {Math.round(point.x / 100)} m · y {Math.round(point.y / 100)} m
        </div>
      </div>
      {dialog}
    </div>
  );
}
