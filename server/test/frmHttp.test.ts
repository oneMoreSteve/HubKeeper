import { describe, expect, it } from 'vitest';
import { FrmHttpClient } from '../src/frm/httpClient.js';

function fake(status: number, body: unknown) {
  const calls: { url: string; method?: string; headers?: Record<string, string>; body?: string }[] = [];
  return {
    calls,
    fetchImpl: async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
      calls.push({ url, ...init });
      return { status, text: async () => (body === undefined ? '' : JSON.stringify(body)) };
    },
  };
}

describe('FrmHttpClient', () => {
  it('lit en GET et écrit en POST avec le jeton FRM', async () => {
    const f = fake(200, [{ CircuitGroupID: 0 }]);
    const c = new FrmHttpClient('http://satisfactory-server:8080/', { fetchImpl: f.fetchImpl });
    expect(await c.frm('getPower')).toEqual([{ CircuitGroupID: 0 }]);
    await c.frm('setEnabled', { ID: 'x', status: true }, 'jeton');
    expect(f.calls[0]).toMatchObject({ url: 'http://satisfactory-server:8080/getPower', method: 'GET' });
    expect(f.calls[1]).toMatchObject({ url: 'http://satisfactory-server:8080/setEnabled', method: 'POST', body: '{"ID":"x","status":true}' });
    expect(f.calls[1]!.headers!['X-FRM-Authorization']).toBe('jeton');
  });
  it('traduit 404, 401 et refuse un nom d’endpoint douteux', async () => {
    await expect(new FrmHttpClient('http://h:8080', { fetchImpl: fake(404, {}).fetchImpl }).frm('getNope')).rejects.toMatchObject({ errorCode: 'endpoint_not_found' });
    await expect(new FrmHttpClient('http://h:8080', { fetchImpl: fake(401, {}).fetchImpl }).frm('setEnabled', {}, 'x')).rejects.toMatchObject({ errorCode: 'frm_unauthorized' });
    await expect(new FrmHttpClient('http://h:8080', { fetchImpl: fake(200, {}).fetchImpl }).frm('../etc')).rejects.toMatchObject({ errorCode: 'bad_endpoint' });
  });
});
