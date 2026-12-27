import { describe, expect, it } from 'vitest';
import { buildFactories, clusterBuildings, findBottlenecks } from '../src/frm/factories.js';
import { buildTodo } from '../src/frm/todo.js';
import type { MachineView } from '../src/frm/types.js';

const smelter = (id: string, x: number, starving = false): MachineView => ({
  id, name: 'Fonderie', className: 'Build_SmelterMk1_C', recipe: 'Lingot de fer', product: 'Lingot de fer', efficiency: starving ? 0 : 100,
  isProducing: !starving, isPaused: false, isConfigured: true, problems: starving ? ['no_input'] : [], powerConsumed: 4, circuitGroupId: 1, speed: 100,
  somersloops: 0, powerShards: 0,
  inputs: [{ name: 'Minerai de fer', className: 'Desc_OreIron_C', amount: starving ? 0 : 10, max: 100, consumedPerMin: starving ? 0 : 30, maxPerMin: 30 }],
  outputs: [{ name: 'Lingot de fer', className: 'Desc_IronIngot_C', amount: 0, max: 100, producedPerMin: 30, maxPerMin: 30 }],
  location: { x, y: 0, z: 0 },
});
const miner = (id: string, x: number, max: number) => ({ id, name: 'Foreuse Mk.1', className: 'Build_MinerMk1_C', resource: 'Minerai de fer', resourceClass: 'Desc_OreIron_C', current: max, max, efficiency: 100, speed: 100, isProducing: true, isPaused: false, purity: 'Normal' as const, location: { x, y: 0 } });

describe('logistique entre usines', () => {
  it('regroupe par proximité', () => {
    const groups = clusterBuildings([{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 20_000, y: 0 }, { x: 100_000, y: 0 }]);
    expect(groups.map((g) => g.length).sort()).toEqual([1, 3]);
  });

  it('fait le bilan de chaque usine, repère les manques et d’où ils pourraient venir', () => {
    const r = buildFactories({
      machines: [smelter('a', 0), smelter('b', 2000, true), smelter('c', 4000, true)],
      extractors: [miner('m1', 200_000, 60), miner('m2', 202_000, 60)],
      names: [{ x: 199_000, y: 0, name: 'Mine nord' }],
    });
    expect(r.zones).toHaveLength(2);
    const [smelters, mine] = r.zones;
    expect(smelters!.name).toBe('Lingot de fer factory');
    expect(smelters!.imports).toEqual([expect.objectContaining({ name: 'Minerai de fer', net: -90 })]);
    expect(smelters!.exports).toEqual([expect.objectContaining({ name: 'Lingot de fer', net: 90 })]);
    expect(smelters!.starving).toEqual([{ key: 'Desc_OreIron_C', name: 'Minerai de fer', machines: 2 }]);
    expect(mine).toMatchObject({ name: 'Mine nord', custom: true, exports: [expect.objectContaining({ net: 120 })] });
    expect(r.global.find((g) => g.name === 'Minerai de fer')!.net).toBe(30);

    const b = findBottlenecks(r.zones, r.global);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ need: 90, sources: [{ name: 'Mine nord', surplus: 120 }] });

    const todo = buildTodo({ circuits: [], generators: [], machines: [], bottlenecks: b });
    expect(todo[0]).toMatchObject({ id: expect.stringContaining('bottleneck:'), title: 'Lingot de fer factory: short of 90 minerai de fer/min', hint: expect.stringContaining('Mine nord has 120/min to spare') });
  });
});
