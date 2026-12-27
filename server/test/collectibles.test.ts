import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CollectiblesStore, kindOf, podVerdict } from '../src/services/collectibles.js';
import type { PlayerView } from '../src/frm/types.js';

const player = (x: number, y: number, online = true): PlayerView => ({ id: 'p', name: 'Alex', online, hp: 100, location: { x, y, z: 0 } });
const slug = (id: string, x: number, y: number, cls = 'BP_Crystal_C') => ({ ID: id, Name: 'Power Slug', ClassName: cls, location: { x, y, z: 0 } });

async function store() {
  const dir = await mkdtemp(path.join(tmpdir(), 'collect-'));
  return { s: new CollectiblesStore(path.join(dir, 'c.json')), file: path.join(dir, 'c.json') };
}

describe('objets à collecter', () => {
  it('reconnaît les types par classe', () => {
    expect(kindOf('BP_Crystal_C')).toBe('slug1');
    expect(kindOf('BP_Crystal_mk2_C')).toBe('slug2');
    expect(kindOf('BP_Crystal_mk3_C')).toBe('slug3');
    expect(kindOf('BP_WAT1_C')).toBe('somersloop');
    expect(kindOf('BP_WAT2_C')).toBe('mercer');
    expect(kindOf('Build_Foo_C')).toBeNull();
  });

  it('apprend les objets vus et les garde quand ils ne sont plus chargés', async () => {
    const { s, file } = await store();
    expect(s.observe({ slugs: [slug('a', 1000, 1000), slug('b', 50_000, 0, 'BP_Crystal_mk3_C')], artifacts: [], pods: [], players: [] })).toBe(true);
    // Plus personne à proximité : la liste FRM est vide, mais le catalogue garde les objets non ramassés.
    s.observe({ slugs: [], artifacts: [], pods: [], players: [player(200_000, 200_000)] });
    expect(s.list().map((c) => [c.id, c.kind, Boolean(c.collected)])).toEqual([
      ['a', 'slug1', false],
      ['b', 'slug3', false],
    ]);
    await s.save();
    const again = new CollectiblesStore(file);
    await again.load();
    expect(again.list()).toHaveLength(2);
  });

  it('marque ramassé un objet disparu quand un joueur est tout près', async () => {
    const { s } = await store();
    s.observe({ slugs: [slug('a', 1000, 1000), slug('b', 30_000, 0)], players: [] });
    s.observe({ slugs: [], players: [player(1500, 1200)] });
    expect(s.get('a')?.collected?.by).toBe('auto');
    expect(s.get('b')?.collected).toBeUndefined();
  });

  it('ne conclut rien si la liste n’a pas pu être lue', async () => {
    const { s } = await store();
    s.observe({ slugs: [slug('a', 1000, 1000)], players: [] });
    s.observe({ slugs: null, players: [player(1000, 1000)] });
    expect(s.get('a')?.collected).toBeUndefined();
  });

  it('suit les modules de largage : objet requis, ouverture et pillage', async () => {
    const { s } = await store();
    const pod = { ID: 'pod1', location: { x: 10, y: 20, z: 0 }, Opened: false, Looted: false, CostType: 'Item', RequiredItem: { Name: 'Cadre modulaire', ClassName: 'Desc_ModularFrame_C', Amount: 5 }, RequiredPower: 0 };
    s.observe({ pods: [pod], players: [] });
    expect(s.get('pod1')?.pod).toEqual({ opened: false, item: { name: 'Cadre modulaire', className: 'Desc_ModularFrame_C', amount: 5 } });
    s.observe({ pods: [{ ...pod, Opened: true, Looted: true }], players: [] });
    expect(s.get('pod1')?.collected?.by).toBe('auto');
    expect(s.get('pod1')?.pod?.opened).toBe(true);
  });

  it('se coche et se décoche à la main', async () => {
    const { s, file } = await store();
    s.observe({ artifacts: [{ ID: 'w', Name: 'Somersloop', ClassName: 'BP_WAT1_C', location: { x: 5, y: 5, z: 0 } }], players: [] });
    expect(s.setCollected('w', true, 'lea')?.collected).toMatchObject({ by: 'manual', user: 'lea' });
    expect(s.setCollected('w', false, 'lea')?.collected).toBeUndefined();
    expect(s.setCollected('inconnu', true, 'lea')).toBeNull();
    await s.save();
    expect(JSON.parse(await readFile(file, 'utf8')).items).toHaveLength(1);
  });

  it('dit si un module s’ouvre avec les stocks', () => {
    const stock = new Map([['Desc_ModularFrame_C', 7]]);
    expect(podVerdict({ opened: false, item: { name: 'x', className: 'Desc_ModularFrame_C', amount: 5 } }, stock)).toEqual({ have: 7, ready: true });
    expect(podVerdict({ opened: false, item: { name: 'x', className: 'Desc_ModularFrame_C', amount: 10 } }, stock)).toEqual({ have: 7, ready: false });
    expect(podVerdict({ opened: false, power: 20 }, stock)).toBeNull();
  });
});
