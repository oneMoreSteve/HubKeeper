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
import { pl, tx } from '../../i18n';

const DIRS = [tx('east'), tx('southeast'), tx('south'), tx('southwest'), tx('west'), tx('northwest'), tx('north'), tx('northeast')];
function where(z: FactoryZone, hub: { x: number; y: number } | null): string | null {
  if (!hub) return null;
  const dx = z.x - hub.x;
  const dy = z.y - hub.y;
  const m = Math.round(Math.hypot(dx, dy) / 100);
  if (m < 30) return tx('near the HUB');
  const dir = DIRS[Math.round((((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360) / 45) % 8];
  return tx('{0} {1} of the HUB', m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`, dir);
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
              title={tx('Produces {0} · uses {1}', rate(f.produced), rate(f.consumed))}
            >
              {f.name} <span className="tabular-nums">{tone === 'out' ? '+' : '−'}{rate(f.net)}</span>
              {short && <span className="ml-1">{tx('· short of')}</span>}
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
      toast.success(name ? tx('Factory renamed') : tx('Automatic name restored'));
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
        <label className="sr-only" htmlFor={`zn-${z.id}`}>{tx('Factory name')}</label>
        <input id={`zn-${z.id}`} autoFocus value={edit} maxLength={40} onChange={(e) => setEdit(e.target.value)} placeholder={tx('Automatic name')} className="min-h-10 w-56 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-base" />
        <button type="submit" aria-label={tx('Save the name')} className="inline-flex size-10 items-center justify-center rounded-lg bg-accent text-zinc-950">
          <Check className="size-5" />
        </button>
        <button type="button" onClick={() => setEdit(null)} aria-label={tx('Cancel')} className="inline-flex size-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800">
          <X className="size-5" />
        </button>
      </form>
    );
  return (
    <span className="inline-flex items-center gap-2">
      {z.name}
      {isAdmin && (
        <button type="button" onClick={() => setEdit(z.custom ? z.name : '')} aria-label={tx('Rename {0}', z.name)} title={tx('Rename')} className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200">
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
  if (!d.zones.length) return <EmptyState>{tx('No machine recorded yet.')}</EmptyState>;
  const short = d.zones.filter((z) => z.starving.some((s) => z.imports.some((i) => i.key === s.key)));
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">{tx('{0} factor{1|ies|y} (buildings less than 120 m apart).', d.zones.length, pl(d.zones.length))}{' '}{short.length ? <span className="font-semibold text-red-300">{tx('{0} lack{1||s} an ingredient from elsewhere.', short.length, short.length > 1 && 'nt')}</span> : tx('No shortage between factories.')}{' '}{tx('Balance at full speed, based on recipes.')}</p>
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
                    <MapPin className="size-4" aria-hidden />{' '}{tx('Map')}</Link>
                ) : null
              }
            >
              <div className="space-y-3">
                <p className="text-sm text-zinc-400">{tx('{0} building{1}{2} · {3}', z.count, pl(z.count), where(z, d.hub) ? ` · ${where(z, d.hub)}` : '', z.kinds.slice(0, 4).map((k) => `${k.count} × ${k.name}`).join(', '))}</p>
                <Flows title={tx('Short of (to import)')} items={z.imports} tone="in" starving={starving} />
                <Flows title={tx('Surplus (to export)')} items={z.exports} tone="out" />
                {!z.imports.length && !z.exports.length && <p className="text-sm text-zinc-500">{tx('Self-sufficient: produces what it uses.')}</p>}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
