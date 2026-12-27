import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { FactoryOverview, JournalEvent } from '../api/types';
import { useToast } from '../components/Toasts';
import { notifs } from '../lib/notifications';
import { usePrefs } from './usePrefs';
import { MAP_FULL_URL, type Hello, hasDraft, noteHello } from '../lib/relaunch';
import { isCalm } from '../lib/guide';
import { localize, tx } from '../i18n';

export type LiveConnection = 'connecting' | 'open' | 'closed';

const LiveContext = createContext<LiveConnection>('closed');

/**
 * Ouvre le flux « en direct » du backend (SSE) et met à jour le cache des requêtes :
 * vue d'ensemble poussée telle quelle, autres vues relues seulement si elles sont affichées.
 */
export function LiveProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [state, setState] = useState<LiveConnection>('connecting');
  // Lues au moment de l'événement : changer une préférence ne coupe pas le flux.
  const { prefs } = usePrefs();
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      setState('closed');
      return;
    }
    let es: EventSource;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      es = new EventSource('/api/live');
      es.onopen = () => setState('open');
      es.onerror = () => {
        const closed = es.readyState === EventSource.CLOSED;
        setState(closed ? 'closed' : 'connecting');
        // Refus pendant un redémarrage : le navigateur n'insiste pas, on rouvre nous-mêmes.
        if (closed) retry = setTimeout(open, 5_000);
      };
      es.addEventListener('hello', (e) => {
        if (!noteHello(JSON.parse((e as MessageEvent<string>).data) as Hello)) return;
        if (!prefsRef.current.relaunch) return;
        if (hasDraft()) return toast.info(tx('The service restarted. The map was not reopened, to keep what you were typing.'));
        // Rechargement complet : l'écran prend aussi la nouvelle version du portail.
        window.location.replace(MAP_FULL_URL);
      });
      es.addEventListener('overview', (e) => {
        qc.setQueryData(['factory-overview'], localize('', JSON.parse((e as MessageEvent<string>).data) as FactoryOverview));
      });
      es.addEventListener('changed', (e) => {
        const { topics } = JSON.parse((e as MessageEvent<string>).data) as { topics: string[] };
        if (topics.includes('factory')) {
          void qc.invalidateQueries({ queryKey: ['factory-machines'] });
          void qc.invalidateQueries({ queryKey: ['factory-switches'] });
          void qc.invalidateQueries({ queryKey: ['factory-view'] });
        }
        if (topics.includes('players')) void qc.invalidateQueries({ queryKey: ['status'] });
      });
      es.addEventListener('journal', (e) => {
        void qc.invalidateQueries({ queryKey: ['journal'] });
        void qc.invalidateQueries({ queryKey: ['factory-view', 'todo'] });
        const ev = JSON.parse((e as MessageEvent<string>).data) as JournalEvent;
        // Tout ce qui mérite d'être su va dans la cloche de la carte (sauf le chat et les actions d'administration).
        // Fusible et carburant : la cloche les suit elle-même, regroupés par réseau avec les machines touchées.
        const tracked = / out of fuel$|^Fuse blown/.test(ev.title);
        localize('', ev);
        const group = ev.kind === 'session' || ev.kind === 'pause' ? 'server' : ev.kind;
        if (!tracked && !['chat', 'admin', 'save'].includes(ev.kind) && !prefsRef.current.hideJournal.includes(group)) notifs.add({ at: ev.at, level: ev.level, title: ev.title, ...(ev.detail ? { detail: ev.detail } : {}) });
        // Carte affichée : rien par-dessus. Juste après le guide : seulement le critique.
        if (notifs.quiet || (isCalm() && ev.level !== 'critical')) return;
        // Ailleurs, notification à l'écran pour les alertes de l'usine et les pauses automatiques.
        if ((ev.kind === 'alert' || ev.kind === 'pause') && (ev.level === 'critical' || ev.level === 'warning')) toast.error(ev.detail ? `${ev.title} — ${ev.detail}` : ev.title);
        else if (ev.kind === 'alert' && ev.level === 'success') toast.success(ev.title);
      });
    };
    open();
    return () => {
      clearTimeout(retry);
      es.close();
    };
  }, [qc, toast]);

  return <LiveContext.Provider value={state}>{children}</LiveContext.Provider>;
}

export function useLiveConnection(): LiveConnection {
  return useContext(LiveContext);
}

/** Pastille « En direct » : flux ouvert et relevés rapprochés (joueur en ligne). */
export function LiveBadge({ overview }: { overview?: FactoryOverview }) {
  const conn = useLiveConnection();
  const active = overview?.live?.active;
  if (conn !== 'open')
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400" title={tx('Reconnecting to the live feed…')}>
        <span className="size-2 rounded-full bg-zinc-500" />{' '}{tx('Not live')}</span>
    );
  if (active)
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300" title={tx('Player online: updated every {0} s (power) and {1} s (factory)', overview?.live.powerS, overview?.live.factoryS)}>
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
          <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
        </span>{tx('Live')}</span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400" title={overview ? tx('No player online: slower updates (factory every {0} s)', overview.live?.factoryS ?? 60) : ''}>
      <span className="size-2 rounded-full bg-sky-400" />{' '}{tx('Connected · slower updates')}</span>
  );
}
