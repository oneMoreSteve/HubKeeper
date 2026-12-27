import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { JournalService } from '../src/services/journal.js';
import type { ServerGameState } from '../src/sfapi/types.js';

const base: ServerGameState = { activeSessionName: 'Usine', numConnectedPlayers: 0, playerLimit: 4, techTier: 2, activeSchematic: "/x/Schematic_2-3.Schematic_2-3_C'", gamePhase: "/x/GP_Project_Assembly_Phase_1.GP_Project_Assembly_Phase_1'", isGameRunning: true, totalGameDuration: 0, isGamePaused: false, averageTickRate: 30, autoLoadSessionName: '' };

async function make() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-journal-'));
  let now = 1_000_000;
  const j = new JournalService({ file: path.join(dir, 'j.json'), now: () => now });
  return { j, dir, tick: () => (now += 60_000) };
}

describe('JournalService', () => {
  it('détecte coupures, joueurs, paliers, phases et pauses à partir de l’état du jeu', async () => {
    const { j, tick } = await make();
    j.observeGameState(base);
    expect(j.list()).toEqual([]); // référence
    tick();
    j.observeGameState({ ...base, numConnectedPlayers: 2 });
    tick();
    j.observeGameState(null);
    tick();
    j.observeGameState({ ...base, numConnectedPlayers: 2, techTier: 3, activeSchematic: "/x/Schematic_3-1.Schematic_3-1_C'", gamePhase: "/x/GP_Project_Assembly_Phase_2.GP_Project_Assembly_Phase_2'", isGamePaused: true });
    const titles = j.list().map((e) => e.title).reverse();
    expect(titles).toEqual([
      '2 joueurs connectés',
      'Serveur injoignable',
      'Serveur de nouveau en ligne',
      'Tier technologique 3 atteint',
      'Nouveau palier sélectionné au HUB (3-1)',
      'Ascenseur spatial : phase 2',
      'Partie en pause',
    ]);
  });

  it('joueurs nommés via FRM, paliers débloqués, chat dédoublonné, persistance', async () => {
    const { j, dir, tick } = await make();
    j.observePlayers([{ id: '1', name: 'Alex', online: true, hp: 100, location: null }]);
    tick();
    j.observePlayers([
      { id: '1', name: 'Alex', online: false, hp: 100, location: null },
      { id: '2', name: 'Léa', online: true, hp: 100, location: null },
    ]);
    j.observeGameState(base);
    j.observeGameState({ ...base, numConnectedPlayers: 1 }); // ignoré : les noms sont connus
    j.observeSchematics([{ ID: 'a', Name: 'A', ClassName: 'a', TechTier: 1, Type: 'Milestone', Locked: false, Purchased: true, DepLocked: false, Cost: [] }]);
    j.observeSchematics([
      { ID: 'a', Name: 'A', ClassName: 'a', TechTier: 1, Type: 'Milestone', Locked: false, Purchased: true, DepLocked: false, Cost: [] },
      { ID: 'b', Name: 'Logistique', ClassName: 'b', TechTier: 3, Type: 'Milestone', Locked: false, Purchased: true, DepLocked: false, Cost: [] },
    ]);
    const msg = { TimeStamp: 1700000000, ServerTimeStamp: 0, Sender: 'Léa', Type: 'Player', Message: 'Salut' };
    j.observeChat([msg]);
    j.observeChat([msg]);
    const titles = j.list().map((e) => e.title);
    expect(titles).toContain('Léa s’est connecté·e');
    expect(titles).toContain('Alex s’est déconnecté·e');
    expect(titles).toContain('Palier 3 débloqué : Logistique');
    expect(titles.filter((t) => t === 'Salut')).toHaveLength(1);
    expect(titles.some((t) => t.includes('Un joueur'))).toBe(false);
    await j.flush();
    const again = new JournalService({ file: path.join(dir, 'j.json') });
    await again.load();
    again.observeChat([msg]);
    expect(again.list({ kinds: ['chat'] })).toHaveLength(1);
    expect(again.list({ kinds: ['progress'] })[0]!.title).toBe('Palier 3 débloqué : Logistique');
  });

  it('garde au plus max événements et filtre par type', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-journal-'));
    const j = new JournalService({ file: path.join(dir, 'j.json'), max: 3 });
    for (let i = 0; i < 5; i++) j.add({ kind: i % 2 ? 'save' : 'admin', level: 'info', title: `e${i}` });
    expect(j.list().map((e) => e.title)).toEqual(['e4', 'e3', 'e2']);
    expect(j.list({ kinds: ['save'] }).map((e) => e.title)).toEqual(['e3']);
    await j.flush();
  });

  it('ne réinscrit pas une alerte déjà ouverte après redémarrage, et clôt celles rétablies entre-temps', async () => {
    const { j, dir } = await make();
    const alert = (key: string) => ({ key, level: 'critical' as const, title: `Alerte ${key}`, message: 'm', since: '', notify: true });
    j.observeAlert({ at: new Date(2_000_000).toISOString(), kind: 'raised', alert: alert('fuse:1') });
    j.observeAlert({ at: new Date(2_000_000).toISOString(), kind: 'raised', alert: alert('fuse:2') });
    await j.flush();
    const after = new JournalService({ file: path.join(dir, 'j.json') });
    await after.load();
    after.observeAlert({ at: new Date(3_000_000).toISOString(), kind: 'raised', alert: alert('fuse:1') });
    after.reconcileAlerts([alert('fuse:1')]);
    const titles = after.list({ kinds: ['alert'] }).map((e) => e.title);
    expect(titles.filter((t) => t === 'Alerte fuse:1')).toHaveLength(1);
    expect(titles).toContain('Rétabli : Alerte fuse:2');
    await after.flush();
  });

  it('au démarrage, ouvre la session des joueurs déjà en jeu et clôt celles des joueurs partis entre-temps ; note les morts', async () => {
    const { j, tick } = await make();
    j.add({ kind: 'player', level: 'info', title: 'Max s’est connecté·e', actor: 'Max' });
    const pl = (name: string, online: boolean, dead = false) => ({ id: name, name, online, hp: 100, location: null, ...(dead ? { dead } : {}) });
    tick();
    j.observePlayers([pl('Léa', true), pl('Max', false)]);
    expect(j.list().map((e) => e.title)).toEqual(expect.arrayContaining(['Léa s’est connecté·e', 'Max s’est déconnecté·e']));
    const n = j.list().length;
    tick();
    j.observePlayers([pl('Léa', true, true), pl('Max', false)]);
    expect(j.list().length).toBe(n + 1);
    expect(j.list().map((e) => e.title)).toContain('Léa est mort·e');
  });
});
