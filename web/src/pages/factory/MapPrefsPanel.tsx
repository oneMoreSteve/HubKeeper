import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BellPrefs, FramePrefs, MapPrefs, ScopePref } from '../../components/PrefSections';
import { tx } from '../../i18n';

const TABS = [
  { id: 'map', label: tx('Map'), body: MapPrefs },
  { id: 'frame', label: tx('View'), body: FramePrefs },
  { id: 'bell', label: tx('Bell'), body: BellPrefs },
] as const;

/** Préférences de la carte, réglables sans la quitter (plein écran compris) : l'effet se voit derrière. */
export function MapPrefsPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('map');
  const closeRef = useRef<HTMLButtonElement>(null);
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
  const Body = TABS.find((t) => t.id === tab)!.body;
  return (
    <section aria-label={tx('Map preferences')} className="absolute left-2 top-2 z-10 flex max-h-[calc(100%-1rem)] w-[calc(100%-4.75rem)] max-w-sm flex-col rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
      <header className="flex items-center gap-1 border-b border-zinc-800 py-1 pl-2 pr-1">
        <div role="tablist" aria-label={tx('Preferences')} className="flex min-w-0 flex-1">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`min-h-10 rounded-lg px-2.5 text-sm font-semibold ${tab === t.id ? 'text-accent' : 'text-zinc-400 hover:bg-zinc-800'}`}>
              {t.label}
            </button>
          ))}
        </div>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={tx('Close preferences')} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
          <X className="size-5" />
        </button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4" role="tabpanel">
        <Body />
        <div className="border-t border-zinc-800"><ScopePref /></div>
      </div>
    </section>
  );
}
