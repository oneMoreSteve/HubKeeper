import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HistoryService, averageSamples } from '../src/services/history.js';

const state = (players: number, tick = 30) =>
  ({ activeSessionName: 'S', numConnectedPlayers: players, playerLimit: 4, techTier: 1, activeSchematic: '', gamePhase: '', isGameRunning: true, totalGameDuration: 0, isGamePaused: false, averageTickRate: tick, autoLoadSessionName: '' }) as const;

describe('HistoryService', () => {
  it('échantillonne l’état du jeu, agrège en 10 min et persiste', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-hist-'));
    let now = Date.UTC(2026, 11, 13, 10, 0, 0);
    let players = 0;
    let up = true;
    const seen: (string | null)[] = [];
    const svc = new HistoryService({
      client: { queryServerState: async () => { if (!up) throw new Error('down'); return { ...state(players) }; } },
      file: path.join(dir, 'h.json'),
      now: () => now,
      onGameState: (s) => seen.push(s ? s.activeSessionName : null),
    });
    for (let i = 0; i < 25; i++) {
      players = i < 10 ? 2 : 0;
      up = i !== 15;
      await svc.tick();
      now += 60_000;
    }
    const d = svc.series('24h');
    expect(d.points).toHaveLength(25);
    expect(d.points[0]).toMatchObject({ on: 1, pl: 2, tick: 30 });
    expect(d.points[15]).toMatchObject({ on: 0, pl: 0 });
    expect(seen[15]).toBeNull();
    const w = svc.series('7d');
    expect(w.stepSec).toBe(600);
    expect(w.points).toHaveLength(3); // 2 agrégats complets + le paquet en cours
    expect(w.points[0]!.pl).toBe(2);
    await svc.save();
    const again = new HistoryService({ client: { queryServerState: async () => state(1) }, file: path.join(dir, 'h.json'), now: () => now });
    await again.load();
    expect(again.series('24h').points).toHaveLength(25);
  });

  it('ajoute énergie, machines et articles quand le mod répond', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-hist-'));
    const now = Date.UTC(2026, 11, 13, 10, 0, 0);
    const at = new Date(now - 10_000).toISOString();
    const svc = new HistoryService({
      client: { queryServerState: async () => state(1) },
      frm: {
        enabled: true,
        latestPower: () => ({ at, data: [{ groupId: 0, circuits: [], production: 100, consumed: 80, capacity: 150, maxConsumed: 90, fuseTriggered: false, battery: { percent: 50, capacity: 100, differential: 1, timeEmpty: '', timeFull: '' } }] }),
        latestMachines: () => ({ at, data: [{ isProducing: true }, { isProducing: false }] as never }),
        latestProduction: () => ({ at, data: [{ name: 'Vis', className: 'x', type: '', currentProd: 80, maxProd: 160, currentConsumed: 60, maxConsumed: 180, prodPercent: 50, consPercent: 33, net: 20 }] }),
      },
      file: path.join(dir, 'h.json'),
      now: () => now,
    });
    const s = await svc.tick();
    expect(s).toMatchObject({ prod: 100, cons: 80, cap: 150, batt: 50, mp: 1, mt: 2, it: { Vis: [80, 60] } });
    expect(svc.series('24h').items).toEqual(['Vis']);
  });

  it('averageSamples fait la moyenne des champs présents', () => {
    const a = averageSamples([
      { t: 1, on: 1, pl: 2, tick: 30, pz: 0, prod: 10, it: { A: [10, 0] } },
      { t: 2, on: 0, pl: 0, tick: 0, pz: 0 },
    ]);
    expect(a).toMatchObject({ t: 2, on: 0.5, pl: 1, tick: 15, prod: 10, it: { A: [10, 0] } });
  });
});
