import { describe, expect, it } from 'vitest';
import { storageSchema } from '../src/frm/schemas.js';
import { buildStocks } from '../src/frm/stocks.js';

describe('buildStocks', () => {
  it('totalise par article, localise les conteneurs, repère les pleins', () => {
    const storage = [
      { ID: 'c1', Name: 'Vis', ClassName: 'Build_StorageContainerMk1_C', location: { x: 10, y: 20 }, Inventory: [{ Name: 'Vis', ClassName: 'Desc_Screw_C', Amount: 500 }, { Name: 'Vis', ClassName: 'Desc_Screw_C', Amount: 300 }], Slots: 24, SlotsUsed: 23 },
      { ID: 'c2', Name: 'Divers', ClassName: 'Build_StorageContainerMk1_C', location: { x: 0, y: 0 }, Inventory: [{ Name: 'Vis', ClassName: 'Desc_Screw_C', Amount: 100 }], Slots: 24, SlotsUsed: 1 },
      { ID: 'c3', Name: 'Vide', ClassName: 'Build_StorageContainerMk1_C', Inventory: [], Slots: 24, SlotsUsed: 0 },
    ].map((s) => storageSchema.parse(s));
    const v = buildStocks(storage, [{ Name: 'Vis', ClassName: 'Desc_Screw_C', Amount: 4000, MaxAmount: 500, Limit: 5000 }]);
    expect(v.items[0]).toMatchObject({ name: 'Vis', containers: 900, depot: 4000, total: 4900 });
    expect(v.items[0]!.where).toEqual([
      { id: 'c1', name: 'Vis', amount: 800 },
      { id: 'c2', name: 'Divers', amount: 100 },
    ]);
    expect(v.containers[0]).toMatchObject({ id: 'c1', fill: 96, location: { x: 10, y: 20 } });
    expect(v.containers.find((c) => c.id === 'c2')!.location).toBeNull(); // (0,0) = pas de position
    expect(v.depot[0]).toMatchObject({ amount: 4000, limit: 5000, fill: 80 });
    expect(v.summary).toEqual({ containers: 3, nearlyFull: 1, empty: 1 });
  });
});
