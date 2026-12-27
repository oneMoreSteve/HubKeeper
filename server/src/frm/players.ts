import { DIED, JOINED, LEFT } from '../i18n/journalTitles.js';
import type { JournalEvent } from '../services/journal.js';
import type { PlayerView } from './types.js';

/**
 * Fiche des joueurs : santé, session en cours et historique, reconstitués depuis le journal
 * (événements « X s'est connecté·e / déconnecté·e », enregistrés à chaque relevé FRM).
 */
export interface PlayerSession {
  start: number | null;
  end: number | null;
  minutes: number | null;
}
export interface PlayerCard {
  name: string;
  online: boolean;
  hp: number;
  dead: boolean;
  since: number | null;
  lastSeen: number | null;
  todayMin: number;
  weekMin: number;
  deaths7d: number;
  sessions: PlayerSession[];
}

const DAY = 86_400_000;

export function buildPlayerCards(players: PlayerView[], events: JournalEvent[], now = Date.now()): PlayerCard[] {
  const names = new Set<string>(players.map((p) => p.name));
  const byName = new Map<string, JournalEvent[]>();
  for (const e of events) {
    if (e.kind !== 'player' || !e.actor) continue;
    names.add(e.actor);
    byName.set(e.actor, [...(byName.get(e.actor) ?? []), e]);
  }
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const cards: PlayerCard[] = [];
  for (const name of names) {
    const p = players.find((x) => x.name === name);
    const evs = (byName.get(name) ?? []).sort((a, b) => a.at - b.at);
    const sessions: PlayerSession[] = [];
    let open: number | null = null;
    let deaths7d = 0;
    for (const e of evs) {
      if (JOINED.test(e.title)) {
        if (open !== null) sessions.push({ start: open, end: null, minutes: null }); // fin non relevée
        open = e.at;
      } else if (LEFT.test(e.title)) {
        sessions.push({ start: open, end: e.at, minutes: open !== null ? Math.round((e.at - open) / 60_000) : null });
        open = null;
      } else if (DIED.test(e.title) && now - e.at < 7 * DAY) deaths7d++;
    }
    const online = Boolean(p?.online);
    if (online) sessions.push({ start: open, end: null, minutes: open !== null ? Math.round((now - open) / 60_000) : null });
    // Temps de jeu aujourd'hui et sur 7 jours : part de chaque session dans la fenêtre.
    const within = (from: number) =>
      Math.round(
        sessions.reduce((n, s) => {
          if (s.start === null) return n;
          const a = Math.max(s.start, from);
          const b = s.end ?? (online ? now : s.start);
          return b > a ? n + (b - a) : n;
        }, 0) / 60_000,
      );
    const lastOff = [...sessions].reverse().find((s) => s.end !== null)?.end ?? null;
    cards.push({
      name,
      online,
      hp: p ? Math.round(p.hp) : 0,
      dead: Boolean(p?.dead),
      since: online ? open : null,
      lastSeen: online ? now : lastOff,
      todayMin: within(midnight.getTime()),
      weekMin: within(now - 7 * DAY),
      deaths7d,
      sessions: sessions.reverse().slice(0, 10),
    });
  }
  return cards.sort((a, b) => Number(b.online) - Number(a.online) || (b.lastSeen ?? 0) - (a.lastSeen ?? 0) || a.name.localeCompare(b.name));
}
