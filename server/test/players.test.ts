import { describe, expect, it } from 'vitest';
import { buildPlayerCards } from '../src/frm/players.js';
import type { JournalEvent } from '../src/services/journal.js';

const H = 3_600_000;
const ev = (at: number, title: string, actor: string): JournalEvent => ({ id: String(at), at, kind: 'player', level: 'info', title, actor });

describe('fiches joueurs', () => {
  it('reconstitue sessions, temps de jeu, morts et santé', () => {
    const now = new Date('2026-12-14T15:00:00').getTime();
    const events = [
      ev(now - 30 * H, 'Léa s’est connecté·e', 'Léa'),
      ev(now - 28 * H, 'Léa s’est déconnecté·e', 'Léa'),
      ev(now - 2 * H, 'Léa s’est connecté·e', 'Léa'),
      ev(now - 1 * H, 'Léa est mort·e', 'Léa'),
      ev(now - 5 * H, 'Max s’est connecté·e', 'Max'),
      ev(now - 4 * H, 'Max s’est déconnecté·e', 'Max'),
    ];
    const cards = buildPlayerCards(
      [
        { id: '1', name: 'Léa', online: true, hp: 72.4, location: null },
        { id: '2', name: 'Max', online: false, hp: 100, location: null },
      ],
      events,
      now,
    );
    expect(cards.map((c) => c.name)).toEqual(['Léa', 'Max']);
    const lea = cards[0]!;
    expect(lea).toMatchObject({ online: true, hp: 72, since: now - 2 * H, todayMin: 120, weekMin: 240, deaths7d: 1 });
    expect(lea.sessions[0]).toEqual({ start: now - 2 * H, end: null, minutes: 120 });
    expect(lea.sessions[1]).toEqual({ start: now - 30 * H, end: now - 28 * H, minutes: 120 });
    const max = cards[1]!;
    expect(max).toMatchObject({ online: false, since: null, lastSeen: now - 4 * H, todayMin: 60, weekMin: 60 });
  });
});
