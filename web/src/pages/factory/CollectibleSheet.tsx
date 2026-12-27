import { Check, Navigation, Undo2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { describeError, postJson } from '../../api/client';
import type { CollectibleItem } from '../../api/types';
import { useToast } from '../../components/Toasts';
import { useMyPlayer } from '../../hooks/useMyPlayer';
import { Bearing } from './actions';
import { LOCALE, tx } from '../../i18n';

/** Pastille d'un objet à collecter : icône du jeu si disponible, sinon pictogramme du module de largage. */
export function CollectibleIcon({ it, className = 'size-12' }: { it: Pick<CollectibleItem, 'icon' | 'kind'>; className?: string }) {
  return it.icon ? <img src={`/api/factory/icons/${it.icon}`} alt="" className={`${className} shrink-0 rounded-xl bg-zinc-950 p-1`} /> : null;
}

const when = (t: number) => new Date(t).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Fiche d'un objet à collecter : état, ce qu'il faut pour ouvrir un module, guidage, case « ramassé ». */
export function CollectibleSheet({ item, onClose, onGuide }: { item: CollectibleItem | null; onClose: () => void; onGuide: (it: CollectibleItem) => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const qc = useQueryClient();
  const player = useMyPlayer();
  const mark = useMutation({
    mutationFn: (v: { id: string; collected: boolean }) => postJson(`/api/factory/collectibles/${encodeURIComponent(v.id)}`, { collected: v.collected }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['factory-view', 'collectibles'] }),
  });

  useEffect(() => {
    if (!item) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);
  if (!item) return null;

  const pod = item.pod;
  const toggle = async () => {
    try {
      await mark.mutateAsync({ id: item.id, collected: !item.collected });
      toast.success(item.collected ? tx('Back on the list') : tx('Marked as collected'));
      onClose();
    } catch (err) {
      toast.error(describeError(err));
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/50 md:items-end md:justify-start md:bg-transparent md:p-6 md:pt-24" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item.label}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[75vh] w-full space-y-4 overflow-y-auto rounded-t-3xl border-t border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:max-h-[80vh] md:max-w-sm md:rounded-3xl md:border md:shadow-2xl"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-zinc-700 md:hidden" aria-hidden />
        <div className="flex items-start gap-3">
          <CollectibleIcon it={item} />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{tx('To collect')}</div>
            <h2 className="text-lg font-bold leading-snug">{item.label}</h2>
            <div className="mt-1.5">
              {item.collected ? (
                <span className="rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-300">{item.kind === 'pod' ? tx('Already opened') : tx('Collected')}{item.collected.by === 'manual' && item.collected.user ? tx(' (ticked by {0})', item.collected.user) : ''}</span>
              ) : (
                <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-300">{item.kind === 'pod' ? tx('To open') : tx('To pick up')}</span>
              )}
            </div>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={tx('Close')} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
            <X className="size-5" />
          </button>
        </div>

        {pod && !item.collected && (
          <div className={`rounded-xl border p-3 ${pod.verdict?.ready || (!pod.item && !pod.power) ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-zinc-700 bg-zinc-950/60'}`}>
            <div className="text-sm font-semibold text-zinc-200">{tx('To open it')}</div>
            {pod.item ? (
              <div className="mt-2 flex items-center gap-3">
                <img src={`/api/factory/icons/${pod.item.className}`} alt="" className="size-10 rounded-lg bg-zinc-950 p-0.5" onError={(e) => (e.currentTarget.style.display = 'none')} />
                <div className="min-w-0">
                  <div className="font-semibold">
                    {pod.item.amount} × {pod.item.name}
                  </div>
                  {pod.verdict && (
                    <div className={`text-sm ${pod.verdict.ready ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {pod.verdict.ready ? tx('You have {0} in stock: take them before you leave', pod.verdict.have.toLocaleString(LOCALE)) : tx('In stock: {0} of {1}', pod.verdict.have.toLocaleString(LOCALE), pod.item.amount)}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
            {pod.power ? <div className="mt-2 font-semibold">{tx('Supply {0} MW (cable from a power pole)', pod.power)}</div> : null}
            {!pod.item && !pod.power && <div className="mt-1 text-emerald-300">{tx('Nothing to provide: it opens directly.')}</div>}
          </div>
        )}

        {player && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-accent/10 px-3 py-2 text-sm">
            <span className="text-zinc-300">{tx('From {0}', player.name)}</span>
            <Bearing it={{ location: { x: item.x, y: item.y }, bearing: null, distanceM: null }} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => onGuide(item)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent font-semibold text-zinc-950">
            <Navigation className="size-5" aria-hidden />{' '}{tx('Go there')}</button>
          <button type="button" onClick={() => void toggle()} disabled={mark.isPending} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-zinc-700 font-semibold hover:bg-zinc-800">
            {item.collected ? <><Undo2 className="size-5" aria-hidden />{' '}{tx('Not yet')}</> : <><Check className="size-5" aria-hidden /> {item.kind === 'pod' ? tx('Opened') : tx('Collected')}</>}
          </button>
        </div>
        <div className="text-xs text-zinc-500">{tx('x {0} m · y {1} m · seen {2}', Math.round(item.x / 100), Math.round(item.y / 100), when(item.lastSeen))}</div>
      </div>
    </div>
  );
}
