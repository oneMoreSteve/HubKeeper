import { describe, expect, it } from 'vitest';
import { buildChains } from '../src/frm/chains.js';
import type { MachineView } from '../src/frm/types.js';

const m = (id: string, recipe: string, inputs: [string, number, number][], outputs: [string, number, number][], over: Partial<MachineView> = {}): MachineView => ({
  id, name: 'Constructeur', className: 'Build_ConstructorMk1_C', recipe, product: recipe, efficiency: 100, isProducing: true, isPaused: false, isConfigured: true, problems: [], powerConsumed: 4, circuitGroupId: 0, speed: 100, somersloops: 0, powerShards: 0, location: null,
  inputs: inputs.map(([name, cur, max]) => ({ name, amount: 0, max: 0, consumedPerMin: cur, maxPerMin: max })),
  outputs: outputs.map(([name, cur, max]) => ({ name, amount: 0, max: 0, producedPerMin: cur, maxPerMin: max })),
  ...over,
});

describe('buildChains', () => {
  it('construit les niveaux, les liens et repère les goulots', () => {
    const v = buildChains(
      [
        m('s1', 'Lingot de fer', [['Minerai', 30, 30]], [['Lingot', 30, 30]]),
        m('c1', 'Tige', [['Lingot', 15, 15]], [['Tige', 15, 15]]),
        m('c2', 'Vis', [['Tige', 10, 10]], [['Vis', 40, 40]]),
        m('a1', 'Plaque renforcée', [['Vis', 40, 60], ['Plaque', 30, 30]], [['Renforcée', 3.3, 5]], { efficiency: 66, problems: ['slow'] }),
        m('a2', 'Plaque renforcée', [['Vis', 0, 60], ['Plaque', 0, 30]], [['Renforcée', 0, 5]], { isProducing: false, efficiency: 0, problems: ['no_input'] }),
        m('c3', 'Plaque', [['Lingot', 15, 30]], [['Plaque', 30, 40]]),
      ],
      [{ id: 'x1', name: 'Foreuse', className: 'Build_MinerMk1_C', resource: 'Minerai', current: 60, max: 60, efficiency: 100, speed: 100, isProducing: true, isPaused: false, purity: 'Normal', location: null }],
    );
    const lv = Object.fromEntries(v.recipes.map((r) => [r.label, r.level]));
    expect(lv).toEqual({ Minerai: 0, 'Lingot de fer': 1, Tige: 2, Plaque: 2, Vis: 3, 'Plaque renforcée': 4 });
    const pr = v.recipes.find((r) => r.label === 'Plaque renforcée')!;
    expect(pr).toMatchObject({ count: 2, producing: 1, problems: 2, efficiency: 33 });
    expect(v.items.find((i) => i.name === 'Vis')).toMatchObject({ produced: 40, maxConsumed: 120, status: 'short' });
    expect(v.items.find((i) => i.name === 'Renforcée')!.status).toBe('final');
    expect(v.bottlenecks[0]).toMatchObject({ item: 'Vis', deficit: 80, consumers: ['Plaque renforcée'] });
    expect(v.edges.find((e) => e.item === 'Vis')).toMatchObject({ from: 'r:Vis', to: 'r:Plaque renforcée', demand: 120, short: true });
    expect(v.edges.find((e) => e.item === 'Minerai')).toMatchObject({ from: 'x:Minerai', to: 'r:Lingot de fer' });
  });
});
