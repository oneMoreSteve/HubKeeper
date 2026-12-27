import { describe, expect, it } from 'vitest';
import { GameStarts } from '../src/services/gameStarts.js';

describe('démarrages du jeu', () => {
  it('annonce un conteneur redémarré, même sans avoir vu la coupure', async () => {
    let at: string | null = 'A';
    let told = 0;
    const g = new GameStarts({ startedAt: async () => at });
    g.subscribe(() => told++);
    await g.observe(true);
    await g.observe(true);
    expect(g.count).toBe(0);
    at = 'B';
    await g.observe(false);
    expect(told).toBe(0); // pas avant que le jeu réponde
    await g.observe(true);
    await g.observe(true);
    expect([g.count, told]).toEqual([1, 1]);
  });
  it('coupure ou chargement de sauvegarde sans redémarrage : rien', async () => {
    const g = new GameStarts({ startedAt: async () => 'A' });
    for (const ok of [true, false, true]) await g.observe(ok);
    expect(g.count).toBe(0);
  });
  it('sans Docker : le retour après une panne compte, pas un chargement', async () => {
    let loading = true;
    const g = new GameStarts({ startedAt: () => Promise.reject(new Error('x')), isLoading: () => loading });
    for (const ok of [true, false, true]) await g.observe(ok);
    expect(g.count).toBe(0);
    loading = false;
    for (const ok of [false, true, true]) await g.observe(ok);
    expect(g.count).toBe(1);
  });
});
