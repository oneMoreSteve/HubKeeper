import { describe, expect, it } from 'vitest';
import { lowerFirst, normalizeKeys } from '../src/sfapi/normalize.js';

describe('normalizeKeys', () => {
  it('met la première lettre de chaque clé en minuscule, récursivement', () => {
    expect(normalizeKeys({ A: { B: [{ C: 1 }] }, d: 2 })).toEqual({ a: { b: [{ c: 1 }] }, d: 2 });
  });
  it('préserve les clés des maps d’options', () => {
    const input = { ServerOptions: { 'FG.DSAutoPause': 'True' }, Other: { X: 1 } };
    expect(normalizeKeys(input)).toEqual({ serverOptions: { 'FG.DSAutoPause': 'True' }, other: { x: 1 } });
  });
  it('laisse les scalaires et null intacts', () => {
    expect(normalizeKeys(null)).toBeNull();
    expect(normalizeKeys('x')).toBe('x');
    expect(lowerFirst('')).toBe('');
  });
});
