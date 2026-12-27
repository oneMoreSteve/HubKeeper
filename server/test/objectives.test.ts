import { describe, expect, it } from 'vitest';
import { buildObjectives } from '../src/frm/objectives.js';
import { schematicSchema } from '../src/frm/schemas.js';

const cost = (Name: string, total: number, remaining: number) => ({ Name, ClassName: `Desc_${Name}_C`, Amount: total - remaining, MaxAmount: 100, TotalCost: total, RemainingCost: remaining });
const sch = (o: Record<string, unknown>) => schematicSchema.parse(o);

describe('buildObjectives', () => {
  it('compare le reste à livrer au stock du dépôt et des conteneurs', () => {
    const active = sch({ ID: 'S32', Name: 'Véhicules', TechTier: 3, Type: 'Milestone', Cost: [cost('Rotor', 100, 60), cost('Cadre', 25, 25)] });
    const v = buildObjectives({
      hub: [{ ID: 'h', HasActiveMilestone: true, ActiveMilestone: active, ShipDock: true, ShipReturn: '00:00:00', SchName: '' }],
      schematics: [
        active,
        sch({ ID: 'S31', Name: 'Charbon', TechTier: 3, Type: 'Milestone', Purchased: true }),
        sch({ ID: 'S33', Name: 'Acier', TechTier: 3, Type: 'Milestone', Cost: [cost('Fil', 1000, 1000)] }),
        sch({ ID: 'S41', Name: 'Verrouillé', TechTier: 4, Type: 'Milestone', Locked: true }),
        sch({ ID: 'M1', Name: 'Quartz', Type: 'M.A.M.', Purchased: true }),
        sch({ ID: 'A1', Name: 'Vis', Type: 'Alternate' }),
      ],
      elevator: [{ ID: 'e', CurrentPhase: [cost('Placage', 1000, 640)], FullyUpgraded: false, UpgradeReady: false }],
      depot: [{ Name: 'Rotor', ClassName: 'Desc_Rotor_C', Amount: 40, MaxAmount: 100 }],
      world: [{ Name: 'Rotor', ClassName: 'Desc_Rotor_C', Amount: 30, MaxAmount: 100 }, { Name: 'Cadre', ClassName: 'Desc_Cadre_C', Amount: 5, MaxAmount: 50 }],
    });
    expect(v.hub!.name).toBe('Véhicules');
    expect(v.hub!.lines[0]).toMatchObject({ name: 'Rotor', total: 100, remaining: 60, delivered: 40, depot: 40, containers: 30, ready: true });
    expect(v.hub!.lines[1]).toMatchObject({ name: 'Cadre', remaining: 25, ready: false });
    expect(v.elevator!.lines[0]).toMatchObject({ delivered: 360, remaining: 640 });
    expect(v.tiers).toEqual([
      { tier: 3, total: 3, purchased: 1 },
      { tier: 4, total: 1, purchased: 0 },
    ]);
    expect(v.counts).toEqual({ milestones: [1, 4], mam: [1, 1], alternates: [0, 1] });
    expect(v.next.map((n) => n.name)).toEqual(['Acier']);
  });

  it('sans palier actif ni ascenseur', () => {
    const v = buildObjectives({ hub: [], schematics: [], elevator: [], depot: [], world: [] });
    expect(v.hub).toBeNull();
    expect(v.elevator).toBeNull();
  });
});
