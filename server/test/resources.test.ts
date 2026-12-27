import { describe, expect, it } from 'vitest';
import { buildResources, purityOf } from '../src/frm/resources.js';
import { extractorSchema, resourceNodeSchema } from '../src/frm/schemas.js';

describe('buildResources', () => {
  it('associe chaque foreuse au nœud le plus proche et compte les nœuds libres', () => {
    const ex = [
      { ID: 'm1', Name: 'Foreuse Mk.1', Recipe: 'Fer', location: { x: 1000, y: 1000 }, production: [{ Name: 'Fer', CurrentProd: 60, MaxProd: 60, ProdPercent: 100 }], IsProducing: true },
      { ID: 'm2', Name: 'Foreuse Mk.1', Recipe: 'Fer', location: { x: 90000, y: 0 }, production: [{ Name: 'Fer', CurrentProd: 0, MaxProd: 30, ProdPercent: 0 }], IsProducing: false },
    ].map((e) => extractorSchema.parse(e));
    const nodes = [
      { ID: 'n1', Name: 'Fer', Purity: 'Pure', Exploited: true, features: { geometry: { coordinates: { x: 1100, y: 950 } } } },
      { ID: 'n2', Name: 'Fer', Purity: 'Impure', Exploited: true, features: { geometry: { coordinates: { x: 90500, y: 0 } } } },
      { ID: 'n3', Name: 'Fer', Purity: 'Normal', Exploited: false, features: { geometry: { coordinates: { x: 5000, y: 5000 } } } },
      { ID: 'n4', Name: 'Charbon', Purity: 'Pure', Exploited: false, features: { geometry: { coordinates: { x: 1050, y: 1000 } } } },
    ].map((n) => resourceNodeSchema.parse(n));
    const v = buildResources(ex, nodes);
    expect(v.extractors.find((e) => e.id === 'm1')!.purity).toBe('Pure'); // le charbon plus proche est ignoré
    expect(v.extractors.find((e) => e.id === 'm2')!.purity).toBe('Impure');
    const fer = v.byResource.find((r) => r.name === 'Fer')!;
    expect(fer).toMatchObject({ extractors: 2, producing: 1, current: 60, max: 90, nodes: { total: 3, exploited: 2, free: { Impure: 0, Normal: 1, Pure: 0 } } });
    expect(v.byResource.find((r) => r.name === 'Charbon')!.nodes.free.Pure).toBe(1);
  });
  it('lit les puretés FRM', () => {
    expect(purityOf('RP_Inpure')).toBe('Impure');
    expect(purityOf('Pure')).toBe('Pure');
    expect(purityOf('?')).toBeNull();
  });
});
