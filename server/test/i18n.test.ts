import { describe, expect, it } from 'vitest';
import { frName, translateFrm } from '../src/i18n/fr.js';

describe('noms français du jeu', () => {
  it('traduit objets, bâtiments et recettes alternatives, avec repli sur le nom d’origine', () => {
    expect(frName('Iron Plate')).toBe('Plaque de fer');
    expect(frName('Iron Ore')).toBe('Minerai de fer');
    expect(frName('Smelter')).toBe('Fonderie');
    expect(frName('Constructor')).toBe('Constructeur');
    expect(frName('Reinforced Iron Plate')).toBe('Plaque de fer renforcée');
    expect(frName('Alternate: Iron Wire')).toBe('Alternative : Iron Wire');
    expect(frName('Alternate: Wire')).toBe('Alternative : Fil électrique');
    expect(frName('Biomass (Leaves)')).toBe('Biomasse (Feuilles)');
    expect(frName('Ma station perso')).toBe('Ma station perso');
  });

  it('traduit en profondeur les champs de nom, jamais ClassName', () => {
    const raw = [{ Name: 'Smelter', ClassName: 'Build_SmelterMk1_C', Recipe: 'Iron Ingot', production: [{ Name: 'Iron Ingot', ClassName: 'Desc_IronIngot_C' }], ingredients: [{ Name: 'Iron Ore' }] }];
    translateFrm(raw);
    expect(raw[0]).toMatchObject({ Name: 'Fonderie', ClassName: 'Build_SmelterMk1_C', Recipe: 'Lingot de fer', production: [{ Name: 'Lingot de fer', ClassName: 'Desc_IronIngot_C' }], ingredients: [{ Name: 'Minerai de fer' }] });
  });
});

describe('carburant des générateurs (FRM 1.5)', () => {
  it('lit le stock réel et le nom du carburant, pas la forme « Solid »', async () => {
    const { toGeneratorView } = await import('../src/frm/normalize.js');
    const { frmGeneratorSchema } = await import('../src/frm/types.js');
    const g = frmGeneratorSchema.parse({ ID: 'g1', Name: 'Biomass Burner', ClassName: 'Build_GeneratorBiomass_Automated_C', FuelAmount: 0.21, FuelResource: 'Solid', FuelInventory: [{ Name: 'Biomasse', ClassName: 'Desc_GenericBiomass_C', Amount: 197, MaxAmount: 200 }] });
    expect(toGeneratorView(g)).toMatchObject({ fuelAmount: 197, fuelName: 'Biomasse' });
    const empty = frmGeneratorSchema.parse({ ID: 'g2', ClassName: 'Build_GeneratorBiomass_Automated_C', FuelAmount: 0, FuelResource: 'Solid', FuelInventory: [] });
    expect(toGeneratorView(empty)).toMatchObject({ fuelAmount: 0, fuelName: '' });
  });
});
