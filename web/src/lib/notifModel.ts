import type { FaultGroup } from './faults';

/** Notifications rangées dans la cloche de la carte (gardées le temps de l'onglet). */
export interface Notif {
  id: string;
  at: number;
  level: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  detail?: string;
  /** Nombre de fois où la même notification est arrivée. */
  count: number;
  read: boolean;
  /** Cause d'un défaut suivi : la ligne se met à jour tant qu'il dure, puis passe en « réglé ». */
  key?: string;
  spots?: { x: number; y: number; id: string }[];
  settled?: boolean;
  /** Effacée alors que le défaut dure : on ne la remontre pas avant qu'il soit réglé puis revienne. */
  hidden?: boolean;
}
export type NewNotif = Pick<Notif, 'level' | 'title' | 'detail'> & { at?: number };

const MAX = 50;
/** Même alerte avec des chiffres qui changent (« Batteries à 19 % », « à 18 % »). */
const same = (a: string, b: string) => a.replace(/\d+ %/g, '%') === b.replace(/\d+ %/g, '%');
const RESOLVED = /^(Rétabli : |Resolved: )/;

/** Alerte du journal : une répétition met à jour sa ligne ; un « Rétabli » clôt la ligne au lieu d'en ajouter une. */
export function addNotif(list: Notif[], n: NewNotif, id: string, now: number): Notif[] {
  if (RESOLVED.test(n.title)) {
    const title = n.title.replace(RESOLVED, '');
    return list.some((x) => !x.key && !x.settled && same(x.title, title)) ? list.map((x) => (!x.key && same(x.title, title) ? { ...x, settled: true, read: true } : x)) : list;
  }
  const old = list.find((x) => !x.key && same(x.title, n.title));
  const next: Notif = { id: old?.id ?? id, at: n.at ?? now, level: n.level, title: n.title, count: (old?.count ?? 0) + 1, read: false, ...(n.detail ? { detail: n.detail } : {}) };
  return [next, ...list.filter((x) => x !== old)].slice(0, MAX);
}

/**
 * Aligne la cloche sur les défauts en cours. Nouveau défaut : une ligne non lue. Défaut qui dure : sa ligne est
 * mise à jour en silence. Défaut disparu : « réglé ». `quiet` (ouverture de la carte) : l'existant est listé, déjà lu.
 */
export function syncFaults(list: Notif[], groups: FaultGroup[], now: number, quiet: boolean): Notif[] {
  const active = new Map(groups.map((g) => [g.key, g]));
  const fresh: Notif[] = [];
  const rest: Notif[] = [];
  let changed = false;
  for (const n of list) {
    const g = n.key ? active.get(n.key) : undefined;
    if (!n.key) rest.push(n);
    else if (!g) {
      if (n.hidden) changed = true;
      else if (n.settled) rest.push(n);
      else {
        changed = true;
        rest.push({ ...n, settled: true, read: true });
      }
    } else {
      active.delete(n.key);
      const cur = { level: g.level, title: g.title, detail: g.detail, spots: g.spots };
      if (n.settled) {
        changed = true;
        fresh.push({ ...n, ...cur, at: now, count: n.count + 1, read: quiet, settled: false });
      } else if (n.title !== g.title || n.detail !== g.detail || n.spots?.length !== g.spots.length) {
        changed = true;
        rest.push({ ...n, ...cur });
      } else rest.push(n);
    }
  }
  for (const g of active.values()) {
    changed = true;
    fresh.push({ id: `${g.key}@${now}`, key: g.key, at: now, level: g.level, title: g.title, detail: g.detail, spots: g.spots, count: 1, read: quiet });
  }
  return changed ? [...fresh, ...rest].slice(0, MAX) : list;
}

/** Efface une ligne, ou toutes : un défaut en cours est seulement masqué. */
export function dismiss(list: Notif[], id?: string): Notif[] {
  return list.flatMap((n) => (id && n.id !== id ? [n] : n.key && !n.settled ? [{ ...n, hidden: true, read: true }] : []));
}
