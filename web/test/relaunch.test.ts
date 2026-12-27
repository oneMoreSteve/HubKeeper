import { describe, expect, it } from 'vitest';
import { isDraft, isRestart } from '../src/lib/relaunch';

describe('retour à la carte', () => {
  it('première connexion ou simple reconnexion : rien ; portail ou jeu redémarré : oui', () => {
    const h = { boot: 'a', starts: 0 };
    expect(isRestart(null, h)).toBe(false);
    expect(isRestart(h, { ...h })).toBe(false);
    expect(isRestart(h, { boot: 'b', starts: 0 })).toBe(true);
    expect(isRestart(h, { boot: 'a', starts: 1 })).toBe(true);
  });
  it('saisie en cours', () => {
    const f = (tagName: string, type: string, value: string) => ({ tagName, type, value });
    expect(isDraft(f('INPUT', 'text', 'abc'), false)).toBe(true);
    expect(isDraft(f('INPUT', 'text', ' '), false)).toBe(false);
    expect(isDraft(f('TEXTAREA', 'textarea', 'note'), true)).toBe(true);
    expect(isDraft(f('INPUT', 'checkbox', 'on'), false)).toBe(true);
    expect(isDraft(f('INPUT', 'checkbox', 'on'), true)).toBe(false);
    expect(isDraft(f('INPUT', 'search', 'fer'), false)).toBe(false);
  });
});
