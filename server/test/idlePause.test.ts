import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IdlePauseService } from '../src/services/idlePause.js';

const DAY = 86_400_000;

function fakeClient(initialPlayers: number) {
  const calls: Record<string, string>[] = [];
  let players = initialPlayers;
  let reachable = true;
  return {
    calls,
    setPlayers: (n: number) => (players = n),
    setReachable: (r: boolean) => (reachable = r),
    client: {
      queryServerState: async () => {
        if (!reachable) throw new Error('ECONNREFUSED');
        return { isGameRunning: true, numConnectedPlayers: players } as never;
      },
      applyServerOptions: async (o: Record<string, string>) => {
        calls.push(o);
      },
    },
  };
}

async function make(days: number, players: number) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-idle-'));
  let now = Date.UTC(2026, 11, 12, 12, 0, 0);
  const f = fakeClient(players);
  const svc = new IdlePauseService({ client: f.client, stateFile: path.join(dir, 'state.json'), defaultDays: days, now: () => now });
  await svc.load();
  return { svc, f, dir, advance: (ms: number) => (now += ms), nowRef: () => now };
}

describe('IdlePauseService', () => {
  it('active la pause après N jours sans joueur, pas avant', async () => {
    const { svc, f, advance } = await make(10, 0);
    await svc.tick(); // première observation : point de départ
    advance(9 * DAY);
    await svc.tick();
    expect(f.calls).toEqual([]);
    expect(svc.status().pauseAt).not.toBeNull();
    advance(1 * DAY + 60_000);
    await svc.tick();
    expect(f.calls).toEqual([{ 'FG.DSAutoPause': 'True' }]);
    expect(svc.status().managedPause).toBe(true);
    await svc.tick(); // pas de double application
    expect(f.calls).toHaveLength(1);
  });

  it('libère la pause dès qu’un joueur revient', async () => {
    const { svc, f, advance } = await make(10, 0);
    await svc.tick();
    advance(11 * DAY);
    await svc.tick();
    expect(svc.status().managedPause).toBe(true);
    f.setPlayers(1);
    await svc.tick();
    expect(f.calls.at(-1)).toEqual({ 'FG.DSAutoPause': 'False' });
    expect(svc.status().managedPause).toBe(false);
    expect(svc.status().lastSeenPlayersAt).not.toBeNull();
  });

  it('ne décide rien quand le serveur est injoignable', async () => {
    const { svc, f, advance } = await make(1, 0);
    await svc.tick();
    advance(2 * DAY);
    f.setReachable(false);
    await svc.tick();
    expect(f.calls).toEqual([]);
    expect(svc.status().lastError).toMatch(/ECONNREFUSED/);
  });

  it('persiste l’état et le relit après un redémarrage du backend', async () => {
    const { svc, f, advance, dir, nowRef } = await make(10, 0);
    await svc.tick();
    advance(5 * DAY);
    await svc.tick();
    const svc2 = new IdlePauseService({ client: f.client, stateFile: path.join(dir, 'state.json'), defaultDays: 10, now: nowRef });
    await svc2.load();
    expect(svc2.status().lastSeenPlayersAt).toBe(svc.status().lastSeenPlayersAt);
    advance(6 * DAY);
    await svc2.tick();
    expect(f.calls).toEqual([{ 'FG.DSAutoPause': 'True' }]);
  });

  it('0 jour = désactivé, et la désactivation rend la main au jeu', async () => {
    const { svc, f, advance } = await make(1, 0);
    await svc.tick();
    advance(2 * DAY);
    await svc.tick();
    expect(svc.status().managedPause).toBe(true);
    await svc.setDays(0);
    expect(f.calls.at(-1)).toEqual({ 'FG.DSAutoPause': 'False' });
    expect(svc.status().enabled).toBe(false);
    advance(30 * DAY);
    await svc.tick();
    expect(f.calls).toHaveLength(2);
  });

  describe('pause sur arrêt de l’usine (début de partie)', () => {
    async function makeInactivity(players: number) {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-inact-'));
      let now = Date.UTC(2026, 11, 13, 12, 0, 0);
      let producing = 10;
      let available = true;
      const f = fakeClient(players);
      const events: [string, string, string | undefined][] = [];
      const svc = new IdlePauseService({
        client: f.client,
        stateFile: path.join(dir, 'state.json'),
        defaultDays: 0,
        now: () => now,
        activity: () => (available ? { producing, configured: 40, at: new Date(now - 10_000).toISOString() } : null),
        onEvent: (k, d, r) => events.push([k, d, r]),
      });
      await svc.load();
      await svc.setInactivity({ enabled: true, minutes: 15, thresholdPct: 5 });
      return { svc, f, events, advance: (ms: number) => (now += ms), setProducing: (n: number) => (producing = n), setAvailable: (b: boolean) => (available = b) };
    }

    it('met en pause après 15 min d’arrêt sans joueur, puis lève la pause au retour d’un joueur', async () => {
      const t = await makeInactivity(0);
      t.setProducing(1); // 2,5 % < 5 %
      await t.svc.tick();
      expect(t.svc.status().inactivityPauseAt).not.toBeNull();
      t.advance(14 * 60_000);
      await t.svc.tick();
      expect(t.f.calls).toEqual([]);
      t.advance(60_000);
      await t.svc.tick();
      expect(t.f.calls).toEqual([{ 'FG.DSAutoPause': 'True' }]);
      expect(t.svc.status()).toMatchObject({ managedPause: true, pauseReason: 'inactivity' });
      expect(t.events.at(-1)![0]).toBe('paused');
      expect(t.events.at(-1)![2]).toBe('inactivity');
      t.f.setPlayers(1);
      await t.svc.tick();
      expect(t.f.calls.at(-1)).toEqual({ 'FG.DSAutoPause': 'False' });
      expect(t.svc.status()).toMatchObject({ managedPause: false, pauseReason: null, inactiveSince: null });
    });

    it('remet le compteur à zéro si la production reprend avant l’échéance', async () => {
      const t = await makeInactivity(0);
      t.setProducing(0);
      await t.svc.tick();
      t.advance(10 * 60_000);
      t.setProducing(12);
      await t.svc.tick();
      expect(t.svc.status().inactiveSince).toBeNull();
      t.setProducing(0);
      t.advance(60_000);
      await t.svc.tick();
      t.advance(10 * 60_000);
      await t.svc.tick();
      expect(t.f.calls).toEqual([]); // 10 min depuis le nouvel arrêt : pas encore
    });

    it('avec un joueur en jeu : alerte une seule fois, jamais de pause ; alerte close à la reprise', async () => {
      const t = await makeInactivity(2);
      t.setProducing(0);
      await t.svc.tick();
      t.advance(16 * 60_000);
      await t.svc.tick();
      t.advance(60_000);
      await t.svc.tick();
      expect(t.f.calls).toEqual([]);
      expect(t.events.filter((e) => e[0] === 'inactivity_alert')).toHaveLength(1);
      t.setProducing(20);
      await t.svc.tick();
      expect(t.events.at(-1)![0]).toBe('inactivity_cleared');
    });

    it('sans données du mod, ne décide rien ; désactivée, ne fait rien', async () => {
      const t = await makeInactivity(0);
      t.setAvailable(false);
      await t.svc.tick();
      t.advance(60 * 60_000);
      await t.svc.tick();
      expect(t.f.calls).toEqual([]);
      expect(t.svc.status().activity).toBeNull();
      t.setAvailable(true);
      t.setProducing(0);
      await t.svc.setInactivity({ enabled: false });
      await t.svc.tick();
      t.advance(60 * 60_000);
      await t.svc.tick();
      expect(t.f.calls).toEqual([]);
    });
  });
});
