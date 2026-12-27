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

const KIND: Record<MapKind, string> = {
  machine: 'Machine',
  generator: 'Générateur',
  extractor: 'Extraction',
  storage: 'Conteneur',
  train: 'Train',
  station: 'Gare ou station',
  vehicle: 'Véhicule',
  drone: 'Port de drones',
  player: 'Joueur',
  hub: 'Repère',
  node: 'Gisement',
};
const STATE: Record<MapState, { label: string; cls: string }> = {
  ok: { label: 'En marche', cls: 'bg-emerald-500/15 text-emerald-300' },
  warn: { label: 'À surveiller', cls: 'bg-amber-500/15 text-amber-300' },
  bad: { label: 'À l’arrêt', cls: 'bg-red-500/15 text-red-300' },
  idle: { label: 'Inactif', cls: 'bg-zinc-800 text-zinc-300' },
  info: { label: '', cls: '' },
};
const PROBLEM: Record<MachineProblem, string> = {
  no_input: 'Ingrédient manquant',
  output_full: 'Sortie pleine',
  no_power: 'Sans courant',
  paused: 'En pause',
  unconfigured: 'Sans recette',
  slow: 'Sous-alimentée',
};
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR');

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
              <span className={r.amount <= 0 && title === 'Entrées' ? 'font-semibold text-red-300' : r.max > 0 && r.amount >= r.max && title === 'Sorties' ? 'font-semibold text-amber-300' : 'font-semibold'}>
                {r.amount}
                {r.max > 0 ? `/${r.max}` : ''}
              </span>
              <span className="text-zinc-500"> · {n1(r.rate)}/{n1(r.maxRate)} min</span>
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
      title: resume ? 'Relancer la machine ?' : 'Mettre la machine en pause ?',
      message: `${m.name} — ${m.recipe || m.product}`,
      confirmLabel: resume ? 'Relancer' : 'Mettre en pause',
      danger: !resume,
    });
    if (!ok) return;
    try {
      await setEnabled.mutateAsync({ id: m.id, enabled: resume });
      toast.success(resume ? 'Machine relancée' : 'Machine mise en pause');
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
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Fermer" className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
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
              <div className="font-semibold text-red-200">Arrêtée : il manque {missing.map((i) => i.name).join(', ') || 'un ingrédient'}</div>
              <div className="text-xs text-red-200/80">Vérifiez la foreuse ou le convoyeur qui l’alimente.</div>
            </div>
          </div>
        )}
        {fault === 'no_power' && (
          <div role="status" className="rounded-xl border border-red-500/50 bg-red-500/10 p-3">
            <div className="font-semibold text-red-200">Sans courant{point.g !== undefined && point.g >= 0 ? ` — réseau ${point.g}` : ''}</div>
            <div className="text-xs text-red-200/80">{point.fz ? 'Le fusible du réseau est grillé : réarmez-le en jeu.' : point.g === undefined || point.g < 0 ? 'Aucun câble ne la relie à un réseau.' : 'Le réseau ne produit plus rien : vérifiez ses générateurs et leur carburant.'}</div>
          </div>
        )}
        {fault === 'slow' && (
          <div role="status" className="rounded-xl border border-orange-500/50 bg-orange-500/10 p-3">
            <div className="font-semibold text-orange-200">Sous-alimentée : tourne à {point.e ?? 0} %</div>
            <div className="text-xs text-orange-200/80">{point.q?.length ? `${point.q.join(', ')} : ${point.q.length > 1 ? 'arrivent' : 'arrive'} trop lentement.` : 'Un ingrédient arrive trop lentement.'}</div>
          </div>
        )}
        {fault === 'output_full' && (
          <div role="status" className="rounded-xl border border-blue-500/50 bg-blue-500/10 p-3">
            <div className="font-semibold text-blue-200">Sortie pleine</div>
            <div className="text-xs text-blue-200/80">Sa production ne s’évacue pas assez vite. Rien à faire si le stock en aval est plein exprès.</div>
          </div>
        )}
        {g && g.type !== 'geothermal' && g.fuelAmount <= 0 && !g.isPaused && (
          <div role="status" className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 font-semibold text-red-200">
            À sec : plus de carburant. Rechargez-le ou automatisez son approvisionnement.
          </div>
        )}
        {m && (
          <>
            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-semibold">{m.recipe || 'Sans recette'}</span>
                <span className="font-bold tabular-nums">{m.efficiency} %</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
                <div className={`h-full rounded-full ${m.efficiency >= 90 ? 'bg-emerald-400' : m.efficiency >= 50 ? 'bg-amber-400' : 'bg-red-500'}`} style={{ width: `${Math.min(100, m.efficiency)}%` }} />
              </div>
            </div>
            <Flow title="Entrées" rows={m.inputs.map((i) => ({ name: i.name, amount: i.amount, max: i.max, rate: i.consumedPerMin, maxRate: i.maxPerMin }))} />
            <Flow title="Sorties" rows={m.outputs.map((o) => ({ name: o.name, amount: o.amount, max: o.max, rate: o.producedPerMin, maxRate: o.maxPerMin }))} />
            <div className="divide-y divide-zinc-800">
              <Row label="Consommation" value={`${n1(m.powerConsumed)} MW`} />
              <Row label="Réseau" value={String(m.circuitGroupId)} />
              {m.speed !== 100 && <Row label="Cadence" value={`${m.speed} %`} />}
              {(m.powerShards > 0 || m.somersloops > 0) && <Row label="Améliorations" value={[m.powerShards ? `${m.powerShards} éclat(s)` : '', m.somersloops ? `${m.somersloops} somersloop` : ''].filter(Boolean).join(' · ')} />}
            </div>
            {isAdmin && m.isConfigured && (
              <button type="button" onClick={() => void toggle()} disabled={setEnabled.isPending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 font-semibold hover:bg-zinc-800">
                {m.isPaused ? <><Play className="size-5" aria-hidden /> Relancer</> : <><Pause className="size-5" aria-hidden /> Mettre en pause</>}
              </button>
            )}
          </>
        )}
        {point.k === 'machine' && !m && machines.isLoading && <p className="text-sm text-zinc-400">Chargement…</p>}

        {g && (
          <div className="divide-y divide-zinc-800">
            <Row label="Production" value={`${n1(g.producing)} / ${n1(g.capacity)} MW`} />
            {g.type !== 'geothermal' && <Row label="Carburant" value={`${g.fuelAmount}${g.fuelName ? ` ${g.fuelName}` : ''}`} tone={g.fuelAmount <= 0 ? 'text-red-300' : ''} />}
            {g.supplementPercent !== null && <Row label="Eau" value={`${Math.round(g.supplementPercent)} %`} />}
            <Row label="Réseau" value={String(g.circuitId)} />
            {g.isPaused && <Row label="État" value="En pause" />}
          </div>
        )}

        {c && (
          <div className="space-y-2">
            <Row label="Remplissage" value={`${c.slotsUsed} / ${c.slots} emplacements`} tone={c.fill >= 90 ? 'text-amber-300' : ''} />
            {c.items.length > 0 && (
              <ul className="divide-y divide-zinc-800 rounded-xl bg-zinc-950/60 px-3">
                {c.items.slice(0, 12).map((i) => (
                  <li key={i.name} className="flex justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{i.name}</span>
                    <span className="font-semibold tabular-nums">{i.amount.toLocaleString('fr-FR')}</span>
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
              <Link to="/factory/joueurs" className="text-sm font-semibold text-accent hover:underline">
                Fiche des joueurs
              </Link>
            </div>
          );
        })()}
        {!m && !g && !c && point.k !== 'player' && point.d && <p className="text-[0.9375rem] text-zinc-300">{point.d}</p>}
        {player && point.k !== 'player' && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-accent/10 px-3 py-2 text-sm">
            <span className="text-zinc-300">Depuis {player.name}</span>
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
