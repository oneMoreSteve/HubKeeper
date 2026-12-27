import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useFactoryView } from '../../api/queries';
import type { TodoItem, TodoResponse } from '../../api/types';
import { ActionIcon, mapLink } from './actions';
import { useHushed } from '../../lib/guide';
import { tx } from '../../i18n';

/** Ce qui exige d'agir tout de suite : fusible imminent ou grillé, train déraillé ou en collision imminente. */
export function isUrgent(it: TodoItem): boolean {
  return it.priority === 'critical' && (it.id.startsWith('fuse-soon:') || it.id.startsWith('fuse:') || it.id.startsWith('logistics:train:'));
}

/**
 * Bandeau d'urgence en haut du Compagnon, sur toutes ses vues : clignotant, avec « Voir » qui ouvre la carte
 * sur le lieu. Seulement dans l'interface (aucune notification externe). Fermable jusqu'au prochain incident.
 */
export function UrgentBanner() {
  const todo = useFactoryView<TodoResponse>('todo', 15_000);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const known = useHushed('todo', todo.data?.items?.map((i) => i.id));
  const items = (todo.data?.items ?? []).filter((i) => isUrgent(i) && !hidden.has(i.id) && !known.has(i.id)).slice(0, 2);
  if (!items.length) return null;
  return (
    <div className="space-y-2" role="alert" aria-live="assertive">
      {items.map((it) => {
        const href = mapLink(it);
        return (
          <div key={it.id} className="map-blink flex items-center gap-3 rounded-2xl border-2 border-red-500 bg-red-950/70 p-3 text-red-50 shadow-lg shadow-red-950/50">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-500/30">
              <ActionIcon it={it} className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold leading-tight">{it.title}</div>
              <div className="truncate text-sm text-red-100/85">{it.hint}</div>
            </div>
            {href && (
              <Link to={href} className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-red-500 px-4 font-semibold text-white hover:bg-red-400">{tx('Show')}</Link>
            )}
            <button type="button" onClick={() => setHidden(new Set(hidden).add(it.id))} aria-label={tx('Hide this alert')} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-red-200 hover:bg-red-500/20">
              <X className="size-5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
