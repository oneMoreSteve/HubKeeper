import { ArrowUp, BatteryLow, Boxes, Gift, CircleAlert, Fuel, MapPin, PackageX, Train, User, X, Zap, ZapOff } from 'lucide-react';
import { relativeTo, useMyPlayer } from '../../hooks/useMyPlayer';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { TodoItem, TodoPriority } from '../../api/types';
import { tx } from '../../i18n';

/** Lien « intervenir ici » : la carte centre le repère et entoure les points du groupe. */
export function mapLink(it: Pick<TodoItem, 'location' | 'title' | 'spots'> & { short?: string }): string | null {
  if (!it.location) return null;
  const q = new URLSearchParams({ focus: `${Math.round(it.location.x)},${Math.round(it.location.y)}`, label: it.short || it.title });
  if (it.spots.length > 1) q.set('spots', it.spots.slice(0, 40).map((s) => `${Math.round(s.x)}:${Math.round(s.y)}`).join(';'));
  return `/factory/map?${q.toString()}`;
}

/** Teintes par priorité : la couleur n'est jamais seule, l'icône et le libellé l'accompagnent. */
export const PRIO: Record<TodoPriority, { label: string; card: string; icon: string; chip: string }> = {
  critical: { label: 'Urgent', card: 'border-red-500/50 bg-red-500/10', icon: 'bg-red-500/20 text-red-300', chip: 'border-red-500/60 bg-red-500/15 text-red-300' },
  high: { label: 'Important', card: 'border-orange-500/40 bg-orange-500/5', icon: 'bg-orange-500/15 text-orange-300', chip: 'border-orange-500/50 bg-orange-500/10 text-orange-300' },
  medium: { label: tx('Coming up'), card: 'border-zinc-800 bg-zinc-900/70', icon: 'bg-amber-500/15 text-amber-300', chip: 'border-zinc-700 text-zinc-300' },
  low: { label: tx('Later'), card: 'border-zinc-800 bg-zinc-900/70', icon: 'bg-zinc-800 text-zinc-300', chip: 'border-zinc-700 text-zinc-300' },
};

export function ActionIcon({ it, className = 'size-5' }: { it: TodoItem; className?: string }) {
  if (it.id.startsWith('fuse:')) return <ZapOff className={className} aria-hidden />;
  if (it.id.startsWith('fuse-soon:')) return <Zap className={className} aria-hidden />;
  if (it.id.startsWith('overload:')) return <Zap className={className} aria-hidden />;
  if (it.id.startsWith('battery:')) return <BatteryLow className={className} aria-hidden />;
  if (it.category === 'fuel') return <Fuel className={className} aria-hidden />;
  if (it.category === 'storage') return <Boxes className={className} aria-hidden />;
  if (it.category === 'logistics') return <Train className={className} aria-hidden />;
  if (it.category === 'explore') return <Gift className={className} aria-hidden />;
  if (it.id.includes(':output_full:')) return <PackageX className={className} aria-hidden />;
  return <CircleAlert className={className} aria-hidden />;
}

const DIR_NAMES = [tx('north'), tx('northeast'), tx('east'), tx('southeast'), tx('south'), tx('southwest'), tx('west'), tx('northwest')];

/**
 * Flèche orientée (0 = nord) et distance : depuis le joueur lié au compte s'il est en jeu,
 * sinon depuis le HUB. Savoir où aller sans ouvrir la carte.
 */
export function Bearing({ it, showOrigin = false }: { it: Pick<TodoItem, 'bearing' | 'distanceM' | 'location'>; showOrigin?: boolean }) {
  const player = useMyPlayer();
  const rel = player && it.location ? relativeTo(player, it.location) : it.distanceM !== null && it.bearing !== null ? { distanceM: it.distanceM, bearing: it.bearing } : null;
  if (!rel) return null;
  const origin = player ? tx('from you') : tx('from the HUB');
  if (rel.distanceM < (player ? 15 : 30))
    return <span className={`whitespace-nowrap text-sm font-semibold ${player ? 'text-emerald-300' : 'text-zinc-300'}`}>{player ? tx('right here') : tx('at the HUB')}</span>;
  const d = rel.distanceM >= 1000 ? `${(rel.distanceM / 1000).toFixed(1)} km` : `${rel.distanceM} m`;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-zinc-200" aria-label={tx('{0} {1} {2}#1', d, DIR_NAMES[Math.round(rel.bearing / 45) % 8], origin)} title={tx('From {0}', player ? player.name : tx('the HUB'))}>
      {player ? <User className="size-3.5 text-accent" aria-hidden /> : null}
      <ArrowUp className="size-4 text-accent" style={{ transform: `rotate(${rel.bearing}deg)` }} aria-hidden />
      {d}
      {showOrigin && <span className="font-normal text-zinc-400">{origin}</span>}
    </span>
  );
}

/** Ligne d'action : icône, 2 à 4 mots, direction. Un toucher ouvre le détail. */
export function ActionRow({ it, onOpen, sub }: { it: TodoItem; onOpen: (it: TodoItem) => void; sub?: boolean }) {
  const p = PRIO[it.priority];
  return (
    <li>
      <button type="button" onClick={() => onOpen(it)} className={`flex min-h-15 w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left ${p.card}`}>
        <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl ${p.icon}`}>
          <ActionIcon it={it} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug text-zinc-100">{it.short}</span>
          {sub && it.facts.length > 0 && <span className="block truncate text-xs text-zinc-400">{it.facts.join(' · ')}</span>}
        </span>
        <Bearing it={it} />
      </button>
    </li>
  );
}

/** Panneau de détail qui monte du bas : faits, conseil, « voir sur la carte ». */
export function ActionSheet({ it, onClose, onNext, position }: { it: TodoItem | null; onClose: () => void; onNext?: () => void; position?: string }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!it) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [it, onClose]);
  if (!it) return null;
  const p = PRIO[it.priority];
  const href = mapLink(it);
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/60 md:items-center md:justify-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={it.short}
        onClick={(e) => e.stopPropagation()}
        className="w-full space-y-4 rounded-t-3xl border-t border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:max-w-md md:rounded-3xl md:border"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-zinc-700 md:hidden" aria-hidden />
        <div className="flex items-start gap-3">
          <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl ${p.icon}`}>
            <ActionIcon it={it} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-snug">{it.short}</h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-zinc-400">
              <span>{p.label}</span>
              <Bearing it={it} showOrigin />
              {position && <span>{position}</span>}
            </div>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={tx('Close')} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
            <X className="size-5" />
          </button>
        </div>
        {it.facts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {it.facts.map((f) => (
              <span key={f} className="rounded-full bg-zinc-800 px-3 py-1.5 text-sm text-zinc-200">{f}</span>
            ))}
          </div>
        )}
        <p className="text-[0.9375rem] leading-relaxed text-zinc-300">{it.hint}</p>
        <div className="flex gap-2">
          {href && (
            <Link to={href} onClick={onClose} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 font-bold text-zinc-950 hover:bg-accent-strong">
              <MapPin className="size-5" aria-hidden />{' '}{tx('Show on map')}</Link>
          )}
          {onNext && (
            <button type="button" onClick={onNext} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-zinc-700 px-4 font-semibold hover:bg-zinc-800">{tx('Next')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
