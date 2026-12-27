import { describe, expect, it } from 'vitest';
import { buildOptionViews, normalizeOptionValue } from '../src/services/serverOptions.js';

describe('buildOptionViews', () => {
  it('habille les clés connues et garde les inconnues en brut', () => {
    const views = buildOptionViews(
      { 'FG.DSAutoPause': 'True', 'FG.AutosaveInterval': '300.000000', 'FG.Custom': 'x' },
      { 'FG.NetworkQuality': '2' },
    );
    const keys = views.map((v) => v.key);
    expect(keys).toEqual(['FG.DSAutoPause', 'FG.AutosaveInterval', 'FG.NetworkQuality', 'FG.Custom']);
    expect(views.find((v) => v.key === 'FG.Custom')!.known).toBe(false);
    expect(views[0]).toMatchObject({ type: 'boolean', value: 'True', pendingValue: null, known: true });
    expect(views[2]).toMatchObject({ value: '', pendingValue: '2', known: true });
    expect(views[3]).toMatchObject({ type: 'text', label: 'FG.Custom', known: false });
  });

  it('ne signale pas de valeur en attente identique à la valeur courante', () => {
    const [v] = buildOptionViews({ 'FG.NetworkQuality': '3' }, { 'FG.NetworkQuality': '3' });
    expect(v!.pendingValue).toBeNull();
  });
});

describe('normalizeOptionValue', () => {
  it('convertit booléens, nombres et listes au format du serveur', () => {
    expect(normalizeOptionValue('FG.DSAutoPause', true)).toBe('True');
    expect(normalizeOptionValue('FG.DSAutoPause', 'false')).toBe('False');
    expect(normalizeOptionValue('FG.AutosaveInterval', 600)).toBe('600.0');
    expect(normalizeOptionValue('FG.AutosaveInterval', '600')).toBe('600.0');
    expect(normalizeOptionValue('FG.ServerRestartTimeSlot', 1440)).toBe('1440.0');
    expect(normalizeOptionValue('FG.EnableSeasonalEvents', false)).toBe('False');
    expect(normalizeOptionValue('FG.NetworkQuality', '2')).toBe('2');
    expect(normalizeOptionValue('FG.Inconnue', 'brut')).toBe('brut');
  });
  it('refuse les valeurs hors bornes ou inconnues', () => {
    expect(() => normalizeOptionValue('FG.AutosaveInterval', 10)).toThrow(/minimum/);
    expect(() => normalizeOptionValue('FG.AutosaveInterval', 'abc')).toThrow(/invalide/);
    expect(() => normalizeOptionValue('FG.NetworkQuality', '9')).toThrow(/inconnue/);
  });
});
