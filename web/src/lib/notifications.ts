import { useSyncExternalStore } from 'react';
import { type FaultGroup, faultOfKey } from './faults';
import { addNotif, dismiss, syncFaults, type NewNotif, type Notif } from './notifModel';
import { tx } from '../i18n';

export type { Notif } from './notifModel';

const KEY = 'sfadmin.notifs';
let list: Notif[] = (() => {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as Notif[]).filter((n) => n.key || (!n.spots && !n.title.startsWith(tx('Resolved: ')))) : [];
  } catch {
    return [];
  }
})();
let visible = list.filter((n) => !n.hidden);
let seq = 0;
let quiet = 0;
const subs = new Set<() => void>();
const set = (next: Notif[]) => {
  if (next === list) return;
  list = next;
  visible = list.filter((n) => !n.hidden);
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* pour cette visite */
  }
  for (const f of subs) f();
};

export const notifs = {
  add: (n: NewNotif) => set(addNotif(list, n, `${Date.now()}-${++seq}`, Date.now())),
  /** `kinds` : défauts suivis. Une ligne d'un type qu'on ne suit plus disparaît, sans passer pour « réglée ». */
  sync: (groups: FaultGroup[], kinds: ReadonlySet<string>, first: boolean) => {
    const kept = list.every((n) => !n.key || kinds.has(faultOfKey(n.key))) ? list : list.filter((n) => !n.key || kinds.has(faultOfKey(n.key)));
    set(syncFaults(kept, groups, Date.now(), first));
  },
  readAll: () => list.some((n) => !n.read) && set(list.map((n) => (n.read ? n : { ...n, read: true }))),
  remove: (id: string) => set(dismiss(list, id)),
  clear: () => set(dismiss(list)),
  /** Carte affichée : les alertes vont dans la cloche sans s'afficher par-dessus. Renvoie la fin du mode. */
  hush: () => {
    quiet++;
    return () => void quiet--;
  },
  get quiet() {
    return quiet > 0;
  },
};

export function useNotifs(): Notif[] {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => visible);
}
