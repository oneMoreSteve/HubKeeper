import { Check, MapPin, Pencil, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, describeError } from '../../api/client';
import { useFactoryView } from '../../api/queries';
import type { FactoriesResponse, FactoryZone, ItemFlow } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { useToast } from '../../components/Toasts';
import { Card, EmptyState, Spinner } from '../../components/ui';
import { useIsAdmin } from '../../hooks/useMe';
import { mapLink } from './actions';

const DIRS = ['à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest', 'au nord', 'au nord-est'];
function where(z: FactoryZone, hub: { x: number; y: number } | null): string | null {
  if (!hub) return null;
  const dx = z.x - hub.x;
  const dy = z.y - hub.y;
  const m = Math.round(Math.hypot(dx, dy) / 100);
  if (m < 30) return 'près du HUB';
  const dir = DIRS[Math.round((((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360) / 45) % 8];
  return `à ${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`} ${dir} du HUB`;
}
const rate = (n: number) => `${Math.abs(n) >= 100 ? Math.round(Math.abs(n)) : Math.round(Math.abs(n) * 10) / 10}/min`;

function Flows({ title, items, tone, starving }: { title: string; items: ItemFlow[]; tone: 'in' | 'out'; starving?: Set<string> }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</div>
      <ul className="flex flex-wrap gap-1.5">
        {items.slice(0, 10).map((f) => {
          const short = starving?.has(f.key);
          return (
            <li
              key={f.key}
              className={`rounded-full border px-2.5 py-1 text-sm ${tone === 'out' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : short ? 'border-red-500/60 bg-red-500/15 font-semibold text-red-200' : 'border-amber-500/40 bg-amber-500/10 text-amber-100'}`}
              title={`Produit ${rate(f.produced)} · consomme ${rate(f.consumed)}`}
            >
              {f.name} <span className="tabular-nums">{tone === 'out' ? '+' : '−'}{rate(f.net)}</span>
              {short && <span className="ml-1">· manque</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ZoneName({ z }: { z: FactoryZone }) {
  const isAdmin = useIsAdmin();
  const [edit, setEdit] = useState<string | null>(null);
  const toast = useToast();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (name: string) => api('/api/factory/factories/name', { method: 'PUT', body: JSON.stringify({ x: z.x, y: z.y, name }), headers: { 'Content-Type': 'application/json' } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['factory-view', 'factories'] });
      void qc.invalidateQueries({ queryKey: ['factory-view', 'todo'] });
    },
  });
  const submit = async (name: string) => {
    try {
      await save.mutateAsync(name);
      setEdit(null);
      toast.success(name ? 'Usine renommée' : 'Nom automatique rétabli');
    } catch (err) {
      toast.error(describeError(err));
    }
  };
  if (edit !== null)
    return (
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(edit.trim());
        }}
      >
        <label className="sr-only" htmlFor={`zn-${z.id}`}>
          Nom de l’usine
        </label>
        <input id={`zn-${z.id}`} autoFocus value={edit} maxLength={40} onChange={(e) => setEdit(e.target.value)} placeholder="Nom automatique" className="min-h-10 w-56 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-base" />
        <button type="submit" aria-label="Enregistrer le nom" className="inline-flex size-10 items-center justify-center rounded-lg bg-accent text-zinc-950">
          <Check className="size-5" />
        </button>
        <button type="button" onClick={() => setEdit(null)} aria-label="Annuler" className="inline-flex size-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800">
          <X className="size-5" />
        </button>
      </form>
    );
  return (
    <span className="inline-flex items-center gap-2">
      {z.name}
      {isAdmin && (
        <button type="button" onClick={() => setEdit(z.custom ? z.name : '')} aria-label={`Renommer ${z.name}`} title="Renommer" className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200">
          <Pencil className="size-4" />
        </button>
      )}
    </span>
  );
}

/** Usines : la partie découpée en zones, avec ce que chacune a en trop et ce qui lui manque. */
export function FactoriesView() {
  const q = useFactoryView<FactoriesResponse>('factories', 30_000);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  const d = q.data!;
  if (!d.zones.length) return <EmptyState>Aucune machine relevée pour l’instant.</EmptyState>;
  const short = d.zones.filter((z) => z.starving.some((s) => z.imports.some((i) => i.key === s.key)));
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">
        {d.zones.length} usine{d.zones.length > 1 ? 's' : ''} (bâtiments à moins de 120 m les uns des autres).{' '}
        {short.length ? <span className="font-semibold text-red-300">{short.length} manque{short.length > 1 ? 'nt' : ''} d’un ingrédient venu d’ailleurs.</span> : 'Aucun manque entre usines.'} Bilan à plein régime, d’après les recettes.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {d.zones.map((z) => {
          const starving = new Set(z.starving.map((s) => s.key));
          const href = mapLink({ location: { x: z.x, y: z.y }, title: z.name, spots: z.spots });
          return (
            <Card
              key={z.id}
              title={<ZoneName z={z} />}
              actions={
                href ? (
                  <Link to={href} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-accent hover:bg-zinc-800">
                    <MapPin className="size-4" aria-hidden /> Carte
                  </Link>
                ) : null
              }
            >
              <div className="space-y-3">
                <p className="text-sm text-zinc-400">
                  {z.count} bâtiment{z.count > 1 ? 's' : ''}
                  {where(z, d.hub) ? ` · ${where(z, d.hub)}` : ''} · {z.kinds.slice(0, 4).map((k) => `${k.count} × ${k.name}`).join(', ')}
                </p>
                <Flows title="Lui manque (à importer)" items={z.imports} tone="in" starving={starving} />
                <Flows title="En trop (à exporter)" items={z.exports} tone="out" />
                {!z.imports.length && !z.exports.length && <p className="text-sm text-zinc-500">Autonome : produit ce qu’elle consomme.</p>}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
