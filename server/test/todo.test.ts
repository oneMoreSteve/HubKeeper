import { describe, expect, it } from 'vitest';
import { buildTodo, describeWhere, relativeToHub } from '../src/frm/todo.js';
import type { MachineView } from '../src/frm/types.js';

const machine = (id: string, x: number, y: number, over: Partial<MachineView> = {}): MachineView => ({
  id, name: 'Fonderie', className: 'Build_SmelterMk1_C', recipe: 'Lingot de fer', product: 'Lingot de fer', efficiency: 0,
  isProducing: false, isPaused: false, isConfigured: true, problems: ['no_input'], powerConsumed: 0, circuitGroupId: 1, speed: 100,
  somersloops: 0, powerShards: 0, inputs: [{ name: 'Minerai de fer', amount: 0, max: 100, consumedPerMin: 0, maxPerMin: 30 }], outputs: [],
  location: { x, y, z: 0 }, ...over,
});

describe('À faire', () => {
  it('priorise le fusible, regroupe les machines par zone et localise par rapport au HUB', () => {
    const items = buildTodo({
      circuits: [{ groupId: 1, circuits: [1], production: 0, consumed: 0, capacity: 60, maxConsumed: 90, fuseTriggered: true, battery: null }],
      generators: [{ id: 'g', name: 'Générateur à charbon', className: 'Build_GeneratorCoal_C', type: 'coal', circuitId: 1, producing: 0, capacity: 75, fuelAmount: 0, fuelName: '', canStart: false, isPaused: false, fullBlast: false, supplementPercent: null, nuclearWarning: '', location: { x: 0, y: 0, z: 0 } }],
      machines: [machine('a', 10_000, 0), machine('b', 12_000, 500), machine('c', -50_000, 0), machine('d', 10_500, 0, { problems: ['output_full'], outputs: [{ name: 'Lingot de fer', amount: 100, max: 100, producedPerMin: 0, maxPerMin: 30 }] }), machine('e', 0, 0, { isPaused: true, problems: ['paused'] })],
      containers: [{ id: 's', name: 'Conteneur de stockage', fill: 100, items: [{ name: 'Vis', amount: 500 }], location: { x: 1, y: 1 } }],
      logistics: [{ level: 'critical', kind: 'train', name: 'Fret 1', message: 'derailed', location: { x: 5, y: 5 } }],
      hub: { x: 0, y: 0 },
    });
    expect(items[0]!.priority).toBe('critical');
    expect(items.map((i) => i.title)).toEqual([
      'Fuse blown — grid 1',
      'Train “Fret 1”: derailed',
      '1 generator without fuel',
      '2 machines without ingredients — Lingot de fer',
      '1 machine blocked, output full — Lingot de fer',
      '1 machine without ingredients — Lingot de fer',
      'Storage full: Conteneur de stockage — Vis',
    ]);
    const group = items.find((i) => i.count === 2)!;
    expect(group.detail).toMatch(/Missing: Minerai de fer/);
    expect(group.spots).toHaveLength(2);
    expect(group.where).toBe('110 m east of the HUB');
    expect(group).toMatchObject({ short: 'Lingot de fer: short of Minerai de fer', distanceM: 110, bearing: 91 });
    expect(items[0]).toMatchObject({ short: 'Fuse on grid 1', facts: ['90 MW needed', '60 MW available'] });
  });

  it('décrit la direction depuis le HUB (Y vers le sud)', () => {
    expect(describeWhere({ x: 0, y: -50_000 }, { x: 0, y: 0 })).toBe('500 m north of the HUB');
    expect(describeWhere({ x: 150_000, y: 150_000 }, { x: 0, y: 0 })).toBe('2.1 km southeast of the HUB');
    expect(describeWhere({ x: 100, y: 0 }, { x: 0, y: 0 })).toBe('near the HUB');
    expect(describeWhere(null, { x: 0, y: 0 })).toBeNull();
    expect(relativeToHub({ x: 0, y: -50_000 }, { x: 0, y: 0 })).toEqual({ distanceM: 500, bearing: 0 });
    expect(relativeToHub({ x: -10_000, y: 10_000 }, { x: 0, y: 0 })).toEqual({ distanceM: 141, bearing: 225 });
  });
});
