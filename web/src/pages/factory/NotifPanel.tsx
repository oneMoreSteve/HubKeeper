import { Bell, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { notifs, useNotifs, type Notif } from '../../lib/notifications';

const DOT: Record<Notif['level'], string> = { critical: 'bg-red-500', warning: 'bg-orange-400', success: 'bg-emerald-400', info: 'bg-sky-400' };
const time = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Cloche de la barre d'outils, avec le nombre de notifications non lues. */
export function BellButton({ open, onClick, className }: { open: boolean; onClick: () => void; className: string }) {
  const unread = useNotifs().filter((n) => !n.read);
  const alert = unread.some((n) => n.level === 'critical' || n.level === 'warning');
  const label = unread.length ? `Notifications : ${unread.length} non lue${unread.length > 1 ? 's' : ''}` : 'Notifications';
  return (
    <button type="button" className={`relative ${className}`} onClick={onClick} aria-expanded={open} aria-label={label} title={label}>
      <Bell className="size-5" />
      {unread.length > 0 && (
        <span className={`absolute right-0.5 top-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-bold leading-none ${alert ? 'bg-red-500 text-white' : 'bg-sky-400 text-zinc-950'}`} aria-hidden>
          {unread.length > 99 ? '99+' : unread.length}
        </span>
      )}
    </button>
  );
}

/** Liste des notifications, ouverte à la demande dans un coin de la carte ; l'ouvrir les marque comme lues. */
export function NotifPanel({ onClose, onShow }: { onClose: () => void; onShow: (n: Notif) => void }) {
  const list = useNotifs();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    notifs.readAll();
  }, [list]);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation(); // ne réduit pas la carte agrandie en même temps
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <section aria-label="Notifications" className="absolute left-2 top-2 z-10 flex max-h-[calc(100%-1rem)] w-[calc(100%-4.75rem)] max-w-sm flex-col rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
      <header className="flex items-center gap-1 border-b border-zinc-800 py-1 pl-4 pr-1">
        <h2 className="flex-1 font-bold">Notifications</h2>
        {list.length > 0 && (
          <button type="button" onClick={() => notifs.clear()} className="min-h-10 rounded-lg px-3 text-sm text-zinc-400 hover:bg-zinc-800">
            Tout effacer
          </button>
        )}
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Fermer les notifications" className="inline-flex size-10 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
          <X className="size-5" />
        </button>
      </header>
      {list.length === 0 ? (
        <p className="p-4 text-sm text-zinc-400">Rien à signaler.</p>
      ) : (
        <ul className="min-h-0 divide-y divide-zinc-800 overflow-y-auto overscroll-contain">
          {list.map((n) => (
            <li key={n.id} className={`flex items-start gap-2.5 py-2.5 pl-4 pr-1 text-sm ${n.settled ? 'opacity-60' : ''}`}>
              <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${n.settled ? 'bg-emerald-400' : DOT[n.level]}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="font-semibold leading-snug text-zinc-100">
                  {n.title}
                  {n.count > 1 && <span className="font-normal text-zinc-400"> (× {n.count})</span>}
                </div>
                {n.detail && <div className="leading-snug text-zinc-400">{n.detail}</div>}
                <div className="mt-0.5 text-xs text-zinc-500">
                  {time(n.at)}
                  {n.settled ? ' · réglé' : ''}
                </div>
              </div>
              {n.spots && n.spots.length > 0 && !n.settled && (
                <button type="button" onClick={() => onShow(n)} className="min-h-9 shrink-0 rounded-lg bg-orange-500 px-3 font-bold text-zinc-950">
                  Voir
                </button>
              )}
              <button type="button" onClick={() => notifs.remove(n.id)} aria-label={`Effacer : ${n.title}`} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
