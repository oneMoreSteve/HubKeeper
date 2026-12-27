import { describe, expect, it } from 'vitest';
import { buildMapPoints } from '../src/frm/map.js';
import { resourceNodeSchema } from '../src/frm/schemas.js';
import type { MachineView } from '../src/frm/types.js';

const machine = (over: Partial<MachineView>): MachineView => ({
  id: 'm', name: 'Constructeur', className: 'Build_ConstructorMk1_C', recipe: 'Vis', product: 'Vis', efficiency: 100, isProducing: true, isPaused: false, isConfigured: true, problems: [], powerConsumed: 4, circuitGroupId: 0, speed: 100, somersloops: 0, powerShards: 0, inputs: [], outputs: [], location: { x: 10, y: 20, z: 0 }, ...over,
});

describe('buildMapPoints', () => {
  it('signale les machines sans ingrédient et les générateurs à sec (halo sur la carte)', () => {
    const pts = buildMapPoints({
      machines: [machine({ id: 'b', isProducing: false, problems: ['no_input'] }), machine({ id: 'p', isPaused: true, problems: ['paused'] })],
      generators: [{ id: 'g', name: 'Charbon', className: 'Build_GeneratorCoal_C', type: 'coal', circuitId: 0, producing: 0, capacity: 75, fuelAmount: 0, fuelName: '', canStart: false, isPaused: false, fullBlast: false, supplementPercent: null, nuclearWarning: '', location: { x: 1, y: 2, z: 0 } }],
      players: [], resources: null, stocks: null, logistics: null, hub: [], elevator: [], nodes: [],
    });
    expect(pts.find((p) => p.id === 'b')!.pr).toEqual(['no_input']);
    expect(pts.find((p) => p.id === 'p')!.pr).toBeUndefined();
    expect(pts.find((p) => p.id === 'g')!.pr).toEqual(['no_fuel']);
  });


  it('place les éléments localisés avec leur état, ignore les nœuds exploités et les non localisés', () => {
    const pts = buildMapPoints({
      machines: [machine({ id: 'a' }), machine({ id: 'b', isProducing: false, problems: ['no_input'] }), machine({ id: 'c', efficiency: 40, problems: ['slow'] }), machine({ id: 'd', location: null })],
      generators: [{ id: 'g', name: 'Charbon', className: 'Build_GeneratorCoal_C', type: 'coal', circuitId: 0, producing: 0, capacity: 75, fuelAmount: 0, fuelName: '', canStart: false, isPaused: false, fullBlast: false, supplementPercent: null, nuclearWarning: '', location: { x: 1, y: 2, z: 0 } }],
      players: [
        { id: 'p1', name: 'Léa', online: true, hp: 80, location: { x: 5, y: 5, z: 0 } },
        { id: 'p2', name: 'Max', online: false, hp: 100, location: { x: 6, y: 6, z: 0 } },
      ],
      resources: null,
      stocks: null,
      logistics: null,
      hub: [],
      elevator: [],
      nodes: [
        { ID: 'n1', Name: 'Fer', Purity: 'Pure', Exploited: false, features: { geometry: { coordinates: { x: 100, y: 100 } } } },
        { ID: 'n2', Name: 'Fer', Purity: 'Pure', Exploited: true, features: { geometry: { coordinates: { x: 200, y: 200 } } } },
      ].map((n) => resourceNodeSchema.parse(n)),
    });
    const byId = Object.fromEntries(pts.map((p) => [p.id, p]));
    expect(byId.a!.s).toBe('ok');
    expect(byId.b!.s).toBe('bad');
    expect(byId.c!.s).toBe('warn');
    expect(byId.d).toBeUndefined();
    expect(byId.g).toMatchObject({ k: 'generator', s: 'bad' });
    expect(byId.p1).toMatchObject({ k: 'player', n: 'Léa' });
    expect(byId.p2).toBeUndefined();
    expect(byId.n1).toMatchObject({ k: 'node', d: 'gisement pur libre' });
    expect(byId.n2).toBeUndefined();
  });
});
