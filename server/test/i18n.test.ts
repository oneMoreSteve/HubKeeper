import { describe, expect, it } from 'vitest';
import { enName, frName, localizeDeep, toFrench } from '../src/i18n/translate.js';

describe('French translation of server texts', () => {
  it('uses the official French names of the game', () => {
    expect(frName('Iron Plate')).toBe('Plaque de fer');
    expect(frName('Iron Ore')).toBe('Minerai de fer');
    expect(frName('Smelter')).toBe('Fonderie');
    expect(frName('Alternate: Wire')).toBe('Alternative : Fil électrique');
    expect(frName('Biomass (Leaves)')).toBe('Biomasse (Feuilles)');
    expect(frName('My own station')).toBe('My own station');
    expect(enName('Plaque de fer')).toBe('Iron Plate');
    expect(enName('Iron Plate')).toBe('Iron Plate');
  });

  it('recognises sentences with variable parts, and combinations of them', () => {
    expect(toFrench('Fuse blown — grid 2')).toBe('Fusible grillé — réseau 2');
    expect(toFrench('Resolved: Fuse blown — grid 2')).toBe('Rétabli : Fusible grillé — réseau 2');
    expect(toFrench('3 generators without fuel')).toBe('3 générateurs sans carburant');
    expect(toFrench('1 generator without fuel')).toBe('1 générateur sans carburant');
    expect(toFrench('Iron Ingot factory: short of 12 iron ore/min')).toBe('Usine Lingot de fer : il manque 12 minerai de fer/min');
    expect(toFrench('Alternate: Wire · 80 %')).toBe('Alternative : Fil électrique · 80 %');
    expect(toFrench('118 km/h · to Main factory')).toBe('118 km/h · vers Main factory');
    expect(toFrench('Vehicle: out of fuel')).toBe('Véhicule : plus de carburant');
    expect(toFrench('Drone port: not enough fuel')).toBe('Port de drones : carburant insuffisant');
    expect(toFrench('20 × Iron Plate')).toBe('20 × Plaque de fer');
    expect(toFrench('Something nobody translated')).toBe('Something nobody translated');
  });

  it('leaves identifiers and what people wrote alone', () => {
    const data = localizeDeep(
      { id: 'Iron Plate', name: 'Iron Plate', kind: 'x', sessionName: 'Coal', list: ['Wire'], chat: { kind: 'chat', title: 'Coal' } },
      toFrench,
    );
    expect(data).toEqual({ id: 'Iron Plate', name: 'Plaque de fer', kind: 'x', sessionName: 'Coal', list: ['Fil électrique'], chat: { kind: 'chat', title: 'Coal' } });
  });
});
