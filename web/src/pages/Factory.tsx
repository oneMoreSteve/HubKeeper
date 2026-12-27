import { BatteryCharging, ChevronDown, Flame, MapPin, Pause, Play, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { describeError } from '../api/client';
import { useFactoryMachines, useFactoryOverview, useFactoryRefresh, useFactorySwitches, useSetMachineEnabled, useSetSwitch } from '../api/queries';
import type { CircuitView, FactoryOverview, GeneratorView, MachineProblem, MachineView } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { useToast } from '../components/Toasts';
import { Button, Card, EmptyState, Spinner, inputClass } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { useIsAdmin } from '../hooks/useMe';
import { formatDate, formatTime } from '../lib/format';
import { viewBySlug, type FactoryViewKey } from './factory/registry';
import { NowView } from './factory/NowView';
import { ViewNav } from './factory/ViewNav';
import { LiveBadge } from '../hooks/useLive';
import { WallView } from './factory/WallView';
import { HistoryView } from './factory/HistoryView';
import { JournalView } from './factory/JournalView';
import { ObjectivesView } from './factory/ObjectivesView';
import { StocksView } from './factory/StocksView';
import { ResourcesView } from './factory/ResourcesView';
import { LogisticsView } from './factory/LogisticsView';
import { MapView } from './factory/MapView';
import { ChainsView } from './factory/ChainsView';
import { TodoView, mapLink } from './factory/TodoView';
import { UrgentBanner } from './factory/UrgentBanner';
import { PlayersView } from './factory/PlayersView';
import { FactoriesView } from './factory/FactoriesView';

const PROBLEM_LABEL: Record<MachineProblem, string> = {
  no_input: 'Ingrédient manquant',
  output_full: 'Sortie pleine',
  no_power: 'Sans courant',
  paused: 'En pause',
  unconfigured: 'Sans recette',
  slow: 'Sous-alimentée',
};
const PROBLEM_COLOR: Record<MachineProblem, string> = {
  no_input: 'bg-amber-500/20 text-amber-300',
  output_full: 'bg-sky-500/20 text-sky-300',
  no_power: 'bg-red-500/20 text-red-300',
  paused: 'bg-zinc-600/40 text-zinc-300',
  unconfigured: 'bg-violet-500/20 text-violet-300',
  slow: 'bg-orange-500/20 text-orange-300',
};
const GEN_LABEL: Record<GeneratorView['type'], string> = { biomass: 'Biomasse', coal: 'Charbon', fuel: 'Fioul', nuclear: 'Nucléaire', geothermal: 'Géothermie', other: 'Autre' };

const mw = (n: number) => `${n >= 1000 ? (n / 1000).toFixed(2) + ' GW' : Math.round(n * 10) / 10 + ' MW'}`;

export function FactoryPage() {
  const overview = useFactoryOverview();
  const refresh = useFactoryRefresh();
  const toast = useToast();
  const { view: slug } = useParams();
  const view = viewBySlug(slug);
  const o = overview.data;
  const available = o?.availability === 'available';
  const blocked = view.needsFrm && o && !available;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-bold">
          Compagnon {o && o.availability !== 'disabled' && <LiveBadge overview={o} />}
        </h1>
        <Button
          variant="ghost"
          onClick={() => refresh.mutateAsync().catch((e) => toast.error(describeError(e)))}
          loading={refresh.isPending}
          disabled={!o || o.availability === 'disabled'}
          className="shrink-0"
          aria-label="Relever maintenant"
          title={o?.lastCheckAt ? `Dernier relevé ${formatTime(o.lastCheckAt)}` : 'Relever maintenant'}
        >
          <RefreshCw className="size-4" />
        </Button>
      </div>

      {available && <UrgentBanner />}

      {/* La carte vient en premier ; les autres sections se placent dessous. */}
      {view.key !== 'map' && <ViewNav current={view} />}

      {overview.isLoading && <Spinner />}
      {overview.error && <ErrorBanner error={overview.error} />}
      {blocked && <Unavailable o={o} />}
      {o && !blocked && <FactoryView view={view.key} o={o} />}

      {view.key === 'map' && <ViewNav current={view} below />}
    </div>
  );
}

function FactoryView({ view, o }: { view: FactoryViewKey; o: FactoryOverview }) {
  switch (view) {
    case 'power':
      return <PowerTab o={o} />;
    case 'production':
      return <ProductionTab o={o} />;
    case 'wall':
      return <WallView />;
    case 'history':
      return <HistoryView />;
    case 'journal':
      return <JournalView />;
    case 'objectives':
      return <ObjectivesView />;
    case 'stocks':
      return <StocksView />;
    case 'resources':
      return <ResourcesView />;
    case 'logistics':
      return <LogisticsView />;
    case 'map':
      return <MapView />;
    case 'chains':
      return <ChainsView />;
    case 'todo':
      return <TodoView />;
    case 'players':
      return <PlayersView />;
    case 'factories':
      return <FactoriesView />;
    default:
      return <NowView o={o} />;
  }
}

function Unavailable({ o }: { o: FactoryOverview }) {
  if (o.availability === 'disabled') {
    return (
      <Card title="Intégration désactivée">
        <p className="text-sm text-zinc-300">
          Mettez <code className="rounded bg-zinc-800 px-1">FRM_ENABLED=true</code> dans la configuration du backend une fois le mod
          Ficsit Remote Monitoring installé sur le serveur (voir le README, section « V3 »). Les joueurs n'ont pas besoin du mod.
        </p>
      </Card>
    );
  }
  return (
    <Card title={o.availability === 'unknown' ? 'Premier relevé en cours…' : 'Mod injoignable'}>
      <p className="text-sm text-zinc-300">{o.reason ?? 'En attente de la première réponse du mod.'}</p>
      {o.availability === 'unavailable' && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-400">
          <li>Le mod doit être installé côté serveur dans <code className="rounded bg-zinc-800 px-1">gamefiles/FactoryGame/Mods</code> (avec SML), puis le serveur redémarré.</li>
          <li>Vérifiez dans l'onglet <strong>Mods</strong> qu'il apparaît bien.</li>
          <li>FRM ≥ 1.1 est nécessaire pour répondre sur le port API du jeu.</li>
        </ul>
      )}
    </Card>
  );
}

/** Batteries d'un réseau : charge, sens, et compte à rebours avant le fusible quand elles se vident. */
function BatteryRow({ c }: { c: CircuitView }) {
  const b = c.battery!;
  const f = c.forecast;
  const left = f?.minutesLeft != null ? (f.minutesLeft < 1 ? 'moins d’une minute' : f.minutesLeft < 60 ? `~${Math.round(f.minutesLeft)} min` : `~${Math.floor(f.minutesLeft / 60)} h ${String(Math.round(f.minutesLeft % 60)).padStart(2, '0')}`) : null;
  const tone = f?.level === 'critical' ? 'border-red-500 bg-red-500/10' : f?.level === 'soon' ? 'border-amber-500/60 bg-amber-500/10' : 'border-zinc-800 bg-zinc-950/40';
  const pct = Math.max(0, Math.min(100, Math.round(b.percent)));
  return (
    <div className={`flex items-center gap-3 rounded-xl border p-2.5 ${tone} ${f?.level === 'critical' ? 'map-blink' : ''}`}>
      <BatteryCharging className={`size-5 shrink-0 ${b.differential < 0 ? 'text-amber-300' : 'text-emerald-300'}`} aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="font-semibold">
            Batteries {pct} % <span className="font-normal text-zinc-500">({b.capacity} MWh)</span>
          </span>
          <span className={f?.level === 'critical' ? 'font-bold text-red-300' : f?.level === 'soon' ? 'font-semibold text-amber-300' : 'text-zinc-400'}>
            {b.differential < 0 ? (left ? `Fusible dans ${left} (déficit ${Math.round(-b.differential)} MW)` : `En décharge (${Math.round(-b.differential)} MW)`) : b.differential > 0 ? `En charge, pleines dans ${b.timeFull}` : 'Stables'}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
          <div className={`h-full rounded-full ${pct < 20 ? 'bg-red-500' : pct < 50 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function Gauge({ value, max, danger = false }: { value: number; max: number; danger?: boolean }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
      <div className={`h-full rounded-full ${danger ? 'bg-red-500' : pct > 90 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function PowerTab({ o }: { o: FactoryOverview }) {
  const [powerTab, setPowerTab] = useState<'circuits' | 'generators' | 'switches'>('circuits');
  const circuits = o.power?.data ?? [];
  const gens = useMemo(() => o.generators?.data ?? [], [o.generators]);
  const isAdmin = useIsAdmin();
  const switches = useFactorySwitches(true);
  const setSwitch = useSetSwitch();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const byType = useMemo(() => {
    const map = new Map<GeneratorView['type'], GeneratorView[]>();
    for (const g of gens) map.set(g.type, [...(map.get(g.type) ?? []), g]);
    return [...map.entries()];
  }, [gens]);

  async function toggle(id: string, name: string, on: boolean) {
    const ok = await confirm({
      title: on ? 'Fermer l’interrupteur ?' : 'Ouvrir l’interrupteur ?',
      message: on ? `« ${name} » sera alimenté.` : `« ${name} » sera coupé : tout ce qui est derrière s’arrête.`,
      confirmLabel: on ? 'Alimenter' : 'Couper',
      danger: !on,
    });
    if (!ok) return;
    try {
      await setSwitch.mutateAsync({ id, status: on });
      toast.success(on ? `« ${name} » alimenté` : `« ${name} » coupé`);
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <div className="space-y-4">
      <Segmented
        label="Vue de l’énergie"
        value={powerTab}
        onChange={setPowerTab}
        options={[
          { value: 'circuits', label: `Réseaux (${circuits.length})` },
          { value: 'generators', label: `Générateurs (${gens.length})` },
          { value: 'switches', label: 'Interrupteurs' },
        ]}
      />
      {powerTab === 'circuits' && (
      <Card title="Réseaux électriques">
        {circuits.length === 0 && <EmptyState>Aucun réseau relevé.</EmptyState>}
        <ul className="divide-y divide-zinc-800">
          {circuits.map((c: CircuitView) => (
            <li key={c.groupId} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  Réseau {c.groupId}
                  {c.fuseTriggered && <span className="ml-2 rounded bg-red-500/20 px-1.5 py-0.5 text-xs text-red-300">fusible grillé</span>}
                  {!c.fuseTriggered && c.maxConsumed > c.capacity && <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-xs text-amber-300">demande &gt; capacité</span>}
                </span>
                <span className="text-sm tabular-nums text-zinc-300">
                  {mw(c.consumed)} / {mw(c.capacity)} <span className="text-zinc-500">(pic {mw(c.maxConsumed)})</span>
                </span>
              </div>
              <Gauge value={c.consumed} max={c.capacity} danger={c.fuseTriggered} />
              {c.battery && <BatteryRow c={c} />}
            </li>
          ))}
        </ul>
      </Card>

      )}
      {powerTab === 'generators' && (
      <Card title={<span className="inline-flex items-center gap-2"><Flame className="size-4" /> Générateurs</span>}>
        {gens.length === 0 && <EmptyState>Aucun générateur relevé.</EmptyState>}
        <div className="space-y-4">
          {byType.map(([type, list]) => {
            const empty = list.filter((g) => g.fuelAmount <= 0 && type !== 'geothermal').length;
            return (
              <div key={type}>
                <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
                  {GEN_LABEL[type]} <span className="font-normal text-zinc-500">× {list.length}</span>
                  {empty > 0 && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-xs font-normal text-amber-300">{empty} sans carburant</span>}
                </h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((g) => (
                    <div key={g.id} className={`rounded-lg border p-2 text-xs ${g.fuelAmount <= 0 && type !== 'geothermal' ? 'border-amber-500/40 bg-amber-950/20' : 'border-zinc-800 bg-zinc-950/40'}`}>
                      <div className="flex justify-between gap-2">
                        <span className="min-w-0 truncate font-medium text-zinc-200">{g.name}</span>
                        <span className="shrink-0 tabular-nums text-zinc-400">{mw(g.producing)} / {mw(g.capacity)}</span>
                      </div>
                      <div className="mt-1 text-zinc-500">
                        réseau {g.circuitId}
                        {type !== 'geothermal' && ` · carburant : ${g.fuelAmount}${g.fuelName ? ` ${g.fuelName}` : ''}`}
                        {g.supplementPercent !== null && ` · eau ${Math.round(g.supplementPercent)} %`}
                        {g.isPaused && ' · en pause'}
                        {g.nuclearWarning && g.nuclearWarning !== 'None' && <span className="text-red-300"> · {g.nuclearWarning}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      )}
      {powerTab === 'switches' && (
      <Card title="Interrupteurs">
        {switches.isLoading && <Spinner />}
        {switches.data && switches.data.switches.length === 0 && <EmptyState>Aucun interrupteur dans l'usine.</EmptyState>}
        <ul className="divide-y divide-zinc-800">
          {switches.data?.switches.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 break-words">
                {s.name}
                {s.isPrioritySwitch && <span className="ml-2 rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-400">priorité {s.priority ?? '—'}</span>}
              </span>
              {isAdmin ? (
                <Button variant={s.isOn ? 'secondary' : 'primary'} className="min-h-9 shrink-0 px-2 py-1 text-xs" onClick={() => void toggle(s.id, s.name, !s.isOn)} loading={setSwitch.isPending && setSwitch.variables?.id === s.id}>
                  {s.isOn ? 'Alimenté · couper' : 'Coupé · alimenter'}
                </Button>
              ) : (
                <span className={`text-xs ${s.isOn ? 'text-emerald-300' : 'text-zinc-500'}`}>{s.isOn ? 'Alimenté' : 'Coupé'}</span>
              )}
            </li>
          ))}
        </ul>
      </Card>
      )}
      {dialog}
    </div>
  );
}

type Filter = 'all' | 'stopped' | MachineProblem;

/** Onglets internes d'une vue : un clic plutôt qu'un long défilement. */
function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/70 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 flex-1 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${value === o.value ? 'bg-zinc-800 text-accent' : 'text-zinc-400 hover:text-zinc-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const netClass = (net: number) => (net < 0 ? 'text-red-300' : net === 0 ? 'text-zinc-400' : 'text-emerald-300');

function ProductionTab({ o }: { o: FactoryOverview }) {
  const [prodTab, setProdTab] = useState<'machines' | 'bilan'>('machines');
  // Groupes de machines repliés : un clic pour ouvrir, au lieu d'une très longue liste.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());
  const isAdmin = useIsAdmin();
  const machines = useFactoryMachines(true);
  const setEnabled = useSetMachineEnabled();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const list = useMemo(() => machines.data?.machines ?? [], [machines.data]);
  const sortedProd = useMemo(() => (o.production?.data ?? []).slice().sort((a, b) => a.net - b.net), [o.production]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((m) => {
      if (filter === 'stopped' && (m.isProducing || !m.isConfigured)) return false;
      if (filter !== 'all' && filter !== 'stopped' && !m.problems.includes(filter)) return false;
      if (q && !`${m.name} ${m.recipe} ${m.product}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [list, filter, search]);

  const groups = useMemo(() => {
    const map = new Map<string, MachineView[]>();
    for (const m of filtered) {
      const key = m.recipe || m.product || 'Sans recette';
      map.set(key, [...(map.get(key) ?? []), m]);
    }
    return [...map.entries()].sort((a, b) => {
      const pa = a[1].filter((m) => m.problems.length > 0).length;
      const pb = b[1].filter((m) => m.problems.length > 0).length;
      return pb - pa || a[0].localeCompare(b[0]);
    });
  }, [filtered]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: list.length, stopped: list.filter((m) => m.isConfigured && !m.isProducing).length };
    for (const m of list) for (const p of m.problems) c[p] = (c[p] ?? 0) + 1;
    return c;
  }, [list]);

  async function toggle(m: MachineView) {
    const resume = m.isPaused;
    const ok = await confirm({
      title: resume ? 'Relancer la machine ?' : 'Mettre la machine en pause ?',
      message: `${m.name} — ${m.recipe || m.product}${resume ? ' reprendra la production.' : ' sera mis en veille (standby) jusqu’à ce que vous la relanciez.'}`,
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

  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: 'Toutes' },
    { key: 'stopped', label: 'À l’arrêt' },
    { key: 'no_input', label: PROBLEM_LABEL.no_input },
    { key: 'output_full', label: PROBLEM_LABEL.output_full },
    { key: 'no_power', label: PROBLEM_LABEL.no_power },
    { key: 'slow', label: PROBLEM_LABEL.slow },
    { key: 'paused', label: PROBLEM_LABEL.paused },
    { key: 'unconfigured', label: PROBLEM_LABEL.unconfigured },
  ];

  return (
    <div className="space-y-4">
      <Segmented
        label="Vue de la production"
        value={prodTab}
        onChange={setProdTab}
        options={[
          { value: 'machines', label: `Machines (${list.length})` },
          { value: 'bilan', label: 'Bilan par article' },
        ]}
      />
      {prodTab === 'bilan' && (
      <Card title="Bilan par article" actions={<span className="text-xs text-zinc-500">{o.production ? formatDate(o.production.at) : ''}</span>}>
        {(!o.production || o.production.data.length === 0) && <EmptyState>Pas encore de statistiques de production.</EmptyState>}
        {o.production && o.production.data.length > 0 && (
          <>
            {/* Téléphone : une carte par article */}
            <ul className="divide-y divide-zinc-800 sm:hidden">
              {sortedProd.map((p) => (
                <li key={p.className || p.name} className="py-2 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-medium">{p.name}</span>
                    <span className={`shrink-0 font-semibold tabular-nums ${netClass(p.net)}`}>
                      {p.net > 0 ? '+' : ''}{p.net.toFixed(1)}<span className="text-xs font-normal text-zinc-500"> /min</span>
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-4 text-xs tabular-nums text-zinc-400">
                    <span>Produit {p.currentProd.toFixed(1)} <span className="text-zinc-600">/ {p.maxProd.toFixed(0)}</span></span>
                    <span>Consommé {p.currentConsumed.toFixed(1)} <span className="text-zinc-600">/ {p.maxConsumed.toFixed(0)}</span></span>
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-zinc-500">
                  <tr>
                    <th className="py-1 pr-3">Article</th>
                    <th className="py-1 pr-3 text-right">Production /min</th>
                    <th className="py-1 pr-3 text-right">Consommation /min</th>
                    <th className="py-1 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  {sortedProd.map((p) => (
                    <tr key={p.className || p.name}>
                      <td className="py-1.5 pr-3">{p.name}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {p.currentProd.toFixed(1)} <span className="text-zinc-500">/ {p.maxProd.toFixed(0)}</span>
                      </td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {p.currentConsumed.toFixed(1)} <span className="text-zinc-500">/ {p.maxConsumed.toFixed(0)}</span>
                      </td>
                      <td className={`py-1.5 text-right font-medium tabular-nums ${netClass(p.net)}`}>
                        {p.net > 0 ? '+' : ''}{p.net.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      )}
      {prodTab === 'machines' && (
      <Card
        title={`Machines (${filtered.length}${filtered.length !== list.length ? ` / ${list.length}` : ''})`}
        actions={<input type="search" className={`${inputClass} w-full py-1 text-sm sm:w-48 sm:text-xs`} placeholder="Rechercher une machine, une recette…" value={search} onChange={(e) => setSearch(e.target.value)} />}
      >
        {/* Filtres : une ligne qui défile sur téléphone, plusieurs lignes au-delà */}
        <div className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={() => setFilter(c.key)}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs ${filter === c.key ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-400 hover:text-zinc-100'}`}
            >
              {c.label} <span className="opacity-60">{counts[c.key] ?? 0}</span>
            </button>
          ))}
        </div>
        {machines.isLoading && <Spinner />}
        {machines.error && <ErrorBanner error={machines.error} />}
        {machines.data && list.length === 0 && <EmptyState>Pas encore de relevé des machines (jusqu'à 1 min après le démarrage).</EmptyState>}
        <div className="space-y-2">
          {groups.map(([recipe, ms]) => {
            const producing = ms.filter((m) => m.isProducing).length;
            const issues = ms.filter((m) => m.problems.some((p) => p !== 'paused')).length;
            const open = filter !== 'all' || search.trim() !== '' || openGroups.has(recipe);
            return (
              <div key={recipe} className="rounded-xl border border-zinc-800">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() =>
                    setOpenGroups((cur) => {
                      const next = new Set(cur);
                      if (next.has(recipe)) next.delete(recipe);
                      else next.add(recipe);
                      return next;
                    })
                  }
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-zinc-800/50"
                >
                  <ChevronDown className={`size-4 shrink-0 text-zinc-500 transition ${open ? 'rotate-180' : ''}`} aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-semibold">{recipe}</span>
                  {issues > 0 && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">{issues} à voir</span>}
                  <span className={`shrink-0 text-sm tabular-nums ${producing === ms.length ? 'text-emerald-300' : 'text-zinc-300'}`}>
                    {producing}/{ms.length}
                  </span>
                </button>
                {open && (
                <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
                  {ms.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2 bg-zinc-950/40 p-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{m.name}</span>
                          <span className="text-xs text-zinc-500">{m.speed !== 100 ? `${m.speed} %` : ''}{m.somersloops > 0 ? ` · ${m.somersloops} somersloop` : ''}</span>
                          {m.problems.map((p) => (
                            <span key={p} className={`rounded px-1.5 py-0.5 text-xs ${PROBLEM_COLOR[p]}`}>{PROBLEM_LABEL[p]}</span>
                          ))}
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-zinc-800 sm:w-32">
                            <div className={`h-full ${m.efficiency >= 90 ? 'bg-emerald-400' : m.efficiency >= 50 ? 'bg-amber-400' : 'bg-red-500'}`} style={{ width: `${Math.min(100, m.efficiency)}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-zinc-400">{m.efficiency} %</span>
                        </div>
                        {(m.inputs.length > 0 || m.outputs.length > 0) && (
                          <div className="mt-1 break-words text-xs text-zinc-500">
                            {m.inputs.map((i) => `${i.name} ${i.amount}`).join(' · ')}
                            {m.outputs.length > 0 && ` → ${m.outputs.map((x) => `${x.name} ${x.amount}${x.max ? `/${x.max}` : ''}`).join(', ')}`}
                          </div>
                        )}
                      </div>
                      {m.location && (
                        <Link
                          to={mapLink({ location: m.location, title: `${m.name} — ${m.recipe || m.product || 'sans recette'}`, spots: [] })!}
                          className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center self-start rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-accent sm:self-center"
                          aria-label={`Voir ${m.name} sur la carte`}
                          title="Voir sur la carte"
                        >
                          <MapPin className="size-4" />
                        </Link>
                      )}
                      {isAdmin && m.isConfigured && (
                        <Button
                          variant="ghost"
                          className="min-h-10 min-w-10 shrink-0 self-start px-2 py-1 text-xs sm:self-center"
                          onClick={() => void toggle(m)}
                          loading={setEnabled.isPending && setEnabled.variables?.id === m.id}
                          aria-label={m.isPaused ? `Relancer ${m.name}` : `Mettre en pause ${m.name}`}
                          title={m.isPaused ? 'Relancer' : 'Mettre en pause'}
                        >
                          {m.isPaused ? <><Play className="size-4" /> <span className="hidden sm:inline">Relancer</span></> : <><Pause className="size-4" /> <span className="hidden sm:inline">Pause</span></>}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                )}
              </div>
            );
          })}
        </div>
      </Card>
      )}
      {dialog}
    </div>
  );
}
