import { describe, expect, it } from 'vitest';
import type { MapPoint } from '../src/api/types';
import { framedPlayers } from '../src/lib/autoView';
import { faultGroups, faultOfKey, ripeFaults } from '../src/lib/faults';
import { DEFAULTS, legacyPrefs, mergePatch, resolvePrefs } from '../src/lib/prefs';

describe('préférences', () => {
  it('écran par-dessus compte par-dessus défauts, valeurs abîmées ignorées', () => {
    const p = resolvePrefs({ mapScale: 1.35, blink: false, home: 'https://ailleurs', hideLayers: ['nodes', 'x'], constructor: 'y' }, { mapScale: 0.75, bellDelay: '3' });
    expect(p).toMatchObject({ mapScale: 0.75, blink: false, home: '/', hideLayers: [], bellDelay: 1 });
    expect(Object.keys(p)).toEqual(Object.keys(DEFAULTS));
    expect(resolvePrefs(null, undefined)).toEqual(DEFAULTS);
  });
  it('null rend la valeur par défaut', () => {
    expect(mergePatch({ mapScale: 1.35, blink: false }, { mapScale: null })).toEqual({ blink: false });
  });
  it('reprend les anciens réglages du navigateur, sauf ceux d’origine', () => {
    const old: Record<string, string> = { 'sfadmin.mapScale': '1.35', 'sfadmin.mapLabels': 'product', 'sfadmin.mapGroup': 'off', 'sfadmin.mapPlayer': 'Léa', 'sfadmin.textSize': 'zzz' };
    expect(legacyPrefs((k) => old[k] ?? null)).toEqual({ mapScale: 1.35, mapGroup: false, player: 'Léa' });
    expect(legacyPrefs(() => null)).toEqual({});
  });
});

describe('effet des préférences', () => {
  const pt = (o: Partial<MapPoint>): MapPoint => ({ id: 'm', k: 'machine', x: 1, y: 2, s: 'bad', n: 'Fonderie', ...o });
  it('portée du mode Auto', () => {
    const a = { id: 'a', x: 0, y: 0 };
    const b = { id: 'b', x: 150_000, y: 0 };
    expect(framedPlayers(a, [a, b], new Set())).toEqual([a]);
    expect(framedPlayers(a, [a, b], new Set(), 200_000)).toEqual([a, b]);
    expect(framedPlayers(a, [a, b], new Set(), Infinity)).toEqual([a, b]);
  });
  it('défauts choisis pour la cloche', () => {
    const pts = [pt({ id: '1', pr: ['slow'] }), pt({ id: '2', pr: ['no_input'], q: ['Fer'] })];
    const g = faultGroups(pts, new Set(['slow']));
    expect(g.map((x) => x.title)).toEqual(['Machine sous-alimentée']);
    expect(faultOfKey(g[0]!.key)).toBe('slow');
    expect(faultOfKey('input:Fer')).toBe('no_input');
  });
  it('délai avant de signaler : le courant passe tout de suite, l’existant aussi', () => {
    const stop = pt({ id: '1', pr: ['no_input'] });
    const cut = pt({ id: '2', pr: ['no_power'] });
    const seen = new Map<string, number>();
    expect(ripeFaults([stop], seen, 1e6, 5, true)).toEqual([stop]);
    seen.clear();
    expect(ripeFaults([stop, cut], seen, 1e6, 5, false)).toEqual([cut]);
    expect(ripeFaults([stop], seen, 1e6 + 239_000, 5, false)).toEqual([]);
    expect(ripeFaults([stop], seen, 1e6 + 240_000, 5, false)).toEqual([stop]);
    expect(ripeFaults([], seen, 2e6, 5, false)).toEqual([]);
    expect(ripeFaults([stop], seen, 2e6, 5, false)).toEqual([]); // réparé puis revenu : on recompte
    expect(ripeFaults([stop], new Map(), 1e6, 1, false)).toEqual([stop]);
  });
});
