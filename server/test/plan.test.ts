import { describe, expect, it } from 'vitest';
import { buildPlan, footprint, planSchema, simplify } from '../src/frm/plan.js';

const o = (v: Record<string, unknown>) => planSchema.parse(v);
const box = (x: number, y: number, w: number, h: number, oy = 0) => ({ min: { x: x - w / 2, y: y - h / 2 + oy, z: 0 }, max: { x: x + w / 2, y: y + h / 2 + oy, z: 100 } });
const none = { buildings: [], joints: [], lifts: [], belts: [], cables: [], pipes: [], rails: [] };

describe('plan au sol', () => {
  it('oriente une foreuse : la boîte dépasse du côté de la sortie', () => {
    // Relevé réel : la sortie d'une foreuse Mk.1 est à 800 cm dans l'axe « rotation ».
    for (const [rotation, dx, dy] of [[0, 200, 0], [90, 0, 200], [180, -200, 0], [270, 0, -200]] as const) {
      const b = footprint(o({ ID: 'm', ClassName: 'Build_MinerMk1_C', location: { x: 1000, y: 2000, z: 5, rotation }, BoundingBox: box(1000, 2000, 600, 1400, 200) }))!;
      expect([b.x - 1000, b.y - 2000]).toEqual([dx, dy]);
      expect([b.w, b.h, b.a]).toEqual([600, 1400, (rotation + 270) % 360]);
    }
  });

  it('boîte vide : taille approchée si connue, sinon rien', () => {
    const at = { location: { x: 1, y: 2, z: 0, rotation: 140 }, BoundingBox: box(1, 2, 0, 0) };
    expect(footprint(o({ ID: 'g', ClassName: 'Build_GeneratorIntegratedBiomass_C', ...at }))).toMatchObject({ w: 400, h: 400 });
    expect(footprint(o({ ID: 'h', ClassName: 'Build_HubTerminal_C', ...at }))).toBeNull();
  });

  it('allège les lignes droites et garde les virages', () => {
    const straight = Array.from({ length: 20 }, (_, i) => ({ x: i * 100, y: 0 }));
    expect(simplify(straight)).toHaveLength(2);
    expect(simplify([...straight, { x: 1900, y: 500 }])).toHaveLength(3);
  });

  it('suit les convoyeurs bout à bout jusqu’aux machines et signale un bout libre', () => {
    const belt = (n: number, from: string, to: string) => o({ ID: `b${n}`, Name: 'Convoyeur Mk.2', ClassName: 'Build_ConveyorBeltMk2_C', ItemsPerMinute: 120, SplineData: [{ x: n, y: 0, z: 0 }, { x: n, y: 900, z: 0 }], Connected0: from !== 'None', ConnectedTo0: from, Connected1: to !== 'None', ConnectedTo1: to });
    const m = (ID: string, Recipe: string) => o({ ID, Name: 'Constructeur', Recipe, ClassName: 'Build_ConstructorMk1_C', location: { x: 0, y: 0, z: 0, rotation: 0 }, BoundingBox: box(0, 0, 800, 1000) });
    const p = buildPlan({ ...none, buildings: [m('A', 'Tige'), m('B', 'Vis')], belts: [belt(1, 'A', 'b2'), belt(2, 'b1', 'B'), belt(3, 'inconnu_1', 'None')] });
    expect(p.belts.slice(0, 2).map((b) => [b.from, b.to])).toEqual([['Constructeur (Tige)', 'Constructeur (Vis)'], ['Constructeur (Tige)', 'Constructeur (Vis)']]);
    expect(p.belts[0]).toMatchObject({ mk: 2, rate: 120, pts: [1, 0, 1, 900], open0: false, open1: false });
    expect(p.belts[2]).toMatchObject({ from: 'other building', to: null, open0: false, open1: true });
  });

  it('une boucle de convoyeurs ne bloque pas la recherche', () => {
    const loop = (ID: string, x: string) => o({ ID, ClassName: 'Build_ConveyorBeltMk1_C', location0: { x: 0, y: 0 }, location1: { x: 1, y: 1 }, Connected0: true, ConnectedTo0: x, Connected1: true, ConnectedTo1: x });
    expect(buildPlan({ ...none, belts: [loop('a', 'b'), loop('b', 'a')] }).belts[0]).toMatchObject({ from: null, to: null });
  });

  it('réseau de chaque câble : par les poteaux partagés jusqu’aux machines, étages séparés', () => {
    const mach = (ID: string, x: number, z: number, g: number) => o({ ID, ClassName: 'Build_X_C', location: { x, y: 0, z, rotation: 90 }, BoundingBox: { min: { x: x - 400, y: -400, z }, max: { x: x + 400, y: 400, z: z + 800 } }, PowerInfo: { CircuitGroupID: g } });
    const cable = (ID: string, a: number[], b: number[]) => o({ ID, location0: { x: a[0], y: a[1], z: a[2] }, location1: { x: b[0], y: b[1], z: b[2] } });
    const plan = buildPlan({
      ...none,
      buildings: [mach('a', 0, 0, 3), mach('b', 0, 4000, 5), mach('c', 9000, 0, -1)],
      cables: [
        cable('1', [0, 100, 500], [3000, 0, 700]), // machine a → poteau
        cable('2', [3000, 0, 700], [6000, 0, 700]), // poteau → poteau, même réseau
        cable('3', [0, 100, 4500], [3000, 0, 4700]), // étage du dessus
        cable('4', [9000, 0, 500], [12000, 0, 700]), // machine sans réseau
      ],
    });
    expect(plan.cables.map((c) => [c.id, c.g])).toEqual([['1', 3], ['2', 3], ['3', 5], ['4', null]]);
  });
});
