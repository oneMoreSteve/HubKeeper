import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api, describeError } from '../api/client';
import type { MeResponse } from '../api/types';
import { useToast } from '../components/Toasts';
import { type PrefPatch, type Prefs, legacyPrefs, mergePatch, resolvePrefs } from '../lib/prefs';
import { type TextSizeKey, setTextSize } from '../lib/textSize';
import { useMe } from './useMe';
import { applyLang, tx } from '../i18n';

interface PrefsApi {
  prefs: Prefs;
  set: (patch: PrefPatch) => void;
  /** Cet écran a ses propres réglages, par-dessus ceux du compte. */
  own: boolean;
  setOwn: (on: boolean) => void;
  /** Revient aux valeurs d'origine (de l'écran s'il a ses réglages, sinon du compte). */
  reset: () => void;
}
const Ctx = createContext<PrefsApi | null>(null);

interface Device {
  own: boolean;
  values: Record<string, unknown>;
}
const MIGRATED = 'sfadmin.prefsMigrated';
const keyOf = (uid: string) => `sfadmin.prefs.${uid}`;
function readDevice(uid: string): Device {
  try {
    const d = JSON.parse(localStorage.getItem(keyOf(uid)) ?? 'null') as Device | null;
    if (d && typeof d.values === 'object' && d.values) return { own: Boolean(d.own), values: d.values };
  } catch {
    /* réglages illisibles : on repart du compte */
  }
  return { own: false, values: {} };
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* pour cette visite */
  }
}

/** Page d'accueil choisie : seulement quand on ouvre le portail à sa racine, pas en cliquant sur « Tableau de bord ». */
let openedAtRoot = window.location.pathname === '/';

export function PrefsProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  // Un compte = un jeu de préférences : changer d'utilisateur repart d'un état neuf.
  return me ? <Inner key={me.id} uid={me.id}>{children}</Inner> : null;
}

function Inner({ uid, children }: { uid: string; children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const account = useMe()?.prefs;
  const [device, setDevice] = useState(() => readDevice(uid));
  // Changements pas encore confirmés par le serveur : gardés par-dessus le compte pour ne pas clignoter.
  const [pending, setPending] = useState<Record<string, unknown>>({});
  const queue = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const prefs = useMemo(() => resolvePrefs(mergePatch(account ?? {}, pending), device.own ? device.values : null), [account, pending, device]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const patch = queue.current;
    if (!Object.keys(patch).length) return;
    queue.current = {};
    try {
      const r = await api<{ prefs: Record<string, unknown> }>('/api/auth/prefs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch), keepalive: true });
      qc.setQueryData<MeResponse>(['auth'], (cur) => (cur?.user?.id === uid ? { ...cur, user: { ...cur.user, prefs: r.prefs } } : cur));
      // Une valeur changée entre-temps reste en attente de son propre envoi.
      setPending((cur) => Object.fromEntries(Object.entries(cur).filter(([k, v]) => k in queue.current || patch[k] !== v)));
    } catch (err) {
      queue.current = { ...patch, ...queue.current };
      toast.error(tx('Preferences not saved: {0}', describeError(err)));
    }
  }, [qc, toast, uid]);

  const save = useCallback(
    (patch: Record<string, unknown>) => {
      queue.current = { ...queue.current, ...patch };
      setPending((cur) => ({ ...cur, ...patch }));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 500);
    },
    [flush],
  );
  const putDevice = useCallback(
    (d: Device) => {
      setDevice(d);
      store(keyOf(uid), JSON.stringify(d));
    },
    [uid],
  );
  const set = useCallback(
    (patch: PrefPatch) => (device.own ? putDevice({ own: true, values: mergePatch(device.values, patch) }) : save(patch)),
    [device, putDevice, save],
  );
  const setOwn = useCallback((on: boolean) => putDevice({ own: on, values: {} }), [putDevice]);
  const reset = useCallback(() => {
    if (device.own) return putDevice({ own: true, values: {} });
    save(Object.fromEntries(Object.keys({ ...account, ...pending }).map((k) => [k, null])));
  }, [device.own, putDevice, save, account, pending]);

  // Réglages déjà faits dans ce navigateur : repris une seule fois. Le premier écran les donne au compte,
  // un écran réglé autrement garde les siens.
  useEffect(() => {
    try {
      if (localStorage.getItem(MIGRATED)) return;
      const old = legacyPrefs((k) => localStorage.getItem(k));
      store(MIGRATED, '1');
      if (!Object.keys(old).length) return;
      if (!Object.keys(account ?? {}).length) save(old);
      else {
        const now = resolvePrefs(account);
        const differ = Object.fromEntries(Object.entries(old).filter(([k, v]) => now[k as keyof Prefs] !== v));
        if (Object.keys(differ).length) putDevice({ own: true, values: differ });
      }
    } catch {
      /* sans stockage : rien à reprendre */
    }
    // Reprise unique, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Langue : appliquée une fois enregistrée, car la page se recharge.
  const lang = resolvePrefs(account, device.own ? device.values : null).lang;
  useEffect(() => applyLang(lang), [lang]);
  useEffect(() => setTextSize(prefs.textSize as TextSizeKey), [prefs.textSize]);
  useEffect(() => {
    if (!openedAtRoot) return;
    openedAtRoot = false;
    if (prefs.home !== '/') void navigate(prefs.home, { replace: true });
  }, [prefs.home, navigate]);
  useEffect(() => {
    // Retour sur cet écran : on relit le compte, réglé peut-être depuis un autre appareil. Départ : on envoie ce qui attend.
    const onVis = () => {
      if (document.visibilityState === 'hidden') void flush();
      else if (!Object.keys(queue.current).length) void qc.invalidateQueries({ queryKey: ['auth'] });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void flush();
    };
  }, [flush, qc]);

  const value = useMemo(() => ({ prefs, set, own: device.own, setOwn, reset }), [prefs, set, device.own, setOwn, reset]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsApi {
  const v = useContext(Ctx);
  if (!v) throw new Error(tx('usePrefs outside PrefsProvider'));
  return v;
}
