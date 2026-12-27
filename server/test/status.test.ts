import { describe, expect, it } from 'vitest';
import { computeStatus } from '../src/routes/status.js';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { StatusTracker } from '../src/services/statusTracker.js';
import { mockFetch } from './helpers.js';

const state = (running: boolean) => ({
  data: { serverGameState: { activeSessionName: 'S', isGameRunning: running, numConnectedPlayers: 0, playerLimit: 4 } },
});

function client(specs: Parameters<typeof mockFetch>[0]) {
  return new SatisfactoryClient({ host: 'h', token: 't', fetchImpl: mockFetch(specs).fetchImpl });
}

describe('computeStatus', () => {
  it('online quand HealthCheck et QueryServerState répondent', async () => {
    const s = await computeStatus(client([{ json: { data: { health: 'healthy' } } }, { json: state(true) }]), new StatusTracker(1000), 500);
    expect(s.status).toBe('online');
    expect(s.state?.activeSessionName).toBe('S');
    expect(s.error).toBeNull();
  });

  it('slow quand le tick rate est bas', async () => {
    const s = await computeStatus(client([{ json: { data: { health: 'slow' } } }, { json: state(true) }]), new StatusTracker(1000), 500);
    expect(s.status).toBe('slow');
  });

  it('offline quand le serveur ne répond pas et qu’aucun chargement n’est en cours', async () => {
    const s = await computeStatus(client([{ throws: new Error('timeout') }]), new StatusTracker(1000), 500);
    expect(s.status).toBe('offline');
    expect(s.error?.code).toBe('server_unreachable');
  });

  it('loading pendant le délai de grâce après un LoadGame, puis online au retour', async () => {
    let now = 0;
    const tracker = new StatusTracker(60_000, () => now);
    tracker.markLoading('MaSave');
    const s1 = await computeStatus(client([{ throws: new Error('ECONNREFUSED') }]), tracker, 500);
    expect(s1.status).toBe('loading');
    expect(s1.loadingTarget).toBe('MaSave');

    now = 30_000;
    const s2 = await computeStatus(client([{ json: { data: { health: 'healthy' } } }, { json: state(true) }]), tracker, 500);
    expect(s2.status).toBe('online');
    expect(tracker.isLoading()).toBe(false);
  });

  it('redevient offline une fois le délai de grâce expiré', async () => {
    let now = 0;
    const tracker = new StatusTracker(10_000, () => now);
    tracker.markLoading();
    now = 20_000;
    const s = await computeStatus(client([{ throws: new Error('x') }]), tracker, 500);
    expect(s.status).toBe('offline');
  });
});
