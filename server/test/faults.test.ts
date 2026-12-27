import { describe, expect, it } from 'vitest';
import { ActivityTracker, classifyMachine } from '../src/frm/faults.js';
import { toGeneratorView } from '../src/frm/normalize.js';
import { frmFactorySchema, frmGeneratorSchema } from '../src/frm/types.js';

/** Relevés réels du 24/12/2026. */
const m = (o: { prod: boolean; pct: number; in?: [number, number]; out?: [number, number]; mw: number; fuse?: boolean }) =>
  frmFactorySchema.parse({
    ID: 'm', IsProducing: o.prod, IsConfigured: true, IsPaused: false,
    production: [{ Name: 'P', ProdPercent: o.pct }],
    ingredients: [{ Name: 'A', ClassName: 'A', Amount: o.in?.[1] ?? 1 }],
    InputInventory: o.in ? [{ Name: 'A', ClassName: 'A', Amount: o.in[0], MaxAmount: 100 }] : [],
    OutputInventory: o.out ? [{ Name: 'P', Amount: o.out[0], MaxAmount: o.out[1] }] : [],
    PowerInfo: { CircuitGroupID: 3, FuseTriggered: o.fuse ?? false, PowerConsumed: o.mw, MaxPowerConsumed: 4 },
  });
const p = (x: ReturnType<typeof m>) => classifyMachine(x).problems;

describe('type de défaut', () => {
  it('sans courant : consommation nulle, même avec des ingrédients ou une sortie presque pleine', () => {
    expect(p(m({ prod: false, pct: 0, in: [100, 1], out: [99, 100], mw: 0 }))).toEqual(['no_power']);
    expect(p(m({ prod: false, pct: 0, in: [2, 2], mw: 0 }))).toEqual(['no_power']);
    expect(p(m({ prod: false, pct: 0, in: [0, 1], mw: 0.1, fuse: true }))).toEqual(['no_power']);
  });
  it('sortie pleine : le jeu bloque à 99/100', () => {
    expect(p(m({ prod: false, pct: 33, in: [100, 1], out: [99, 100], mw: 0.1 }))).toEqual(['output_full']);
  });
  it('sous-alimentée en marche, arrêt sans ingrédient, machine saine', () => {
    expect(p(m({ prod: true, pct: 50, in: [3, 3], mw: 4 }))).toEqual(['slow']);
    expect(p(m({ prod: false, pct: 0, mw: 0.1 }))).toEqual(['no_input']);
    expect(p(m({ prod: true, pct: 100, in: [3, 3], mw: 4 }))).toEqual([]);
    expect(p(m({ prod: true, pct: 40, in: [80, 3], mw: 4 }))).toEqual([]); // reprend sa cadence
  });
});

describe('arrêt complet ou à-coups', () => {
  const see = (t: ActivityTracker, x: ReturnType<typeof m>, at: number, running = true) => t.refine(x, classifyMachine(x), at, running);
  const empty = m({ prod: false, pct: 66, in: [1, 3], mw: 0.1 });
  const on = m({ prod: true, pct: 66, in: [3, 3], mw: 4 });
  it('pause de quelques secondes entre deux livraisons : sous-alimentée', () => {
    const t = new ActivityTracker();
    expect(see(t, on, 0)).toEqual(['slow']);
    for (let s = 5; s <= 55; s += 5) expect(see(t, empty, s * 1000)).toEqual(['slow']);
  });
  it('plus rien depuis une minute : arrêt ; un ingrédient qui arrive relance le délai', () => {
    const t = new ActivityTracker();
    see(t, on, 0);
    see(t, empty, 5_000);
    expect(see(t, empty, 66_000)).toEqual(['no_input']);
    expect(see(t, m({ prod: false, pct: 40, in: [2, 3], mw: 0.1 }), 70_000)).toEqual(['slow']);
  });
  it('première observation : cadence nulle = arrêt tout de suite', () => {
    expect(see(new ActivityTracker(), m({ prod: false, pct: 0, mw: 0.1 }), 1e6)).toEqual(['no_input']);
    expect(see(new ActivityTracker(), empty, 1e6)).toEqual(['slow']);
  });
  it('partie en pause : le temps ne compte pas', () => {
    const t = new ActivityTracker();
    see(t, on, 0);
    expect(see(t, empty, 600_000, false)).toEqual(['slow']);
    expect(see(t, empty, 605_000, true)).toEqual(['slow']);
  });
});

describe('générateurs', () => {
  const g = (o: Record<string, unknown>) => toGeneratorView(frmGeneratorSchema.parse({ ID: 'g', ClassName: 'Build_GeneratorBiomass_Automated_C', PowerInfo: { CircuitGroupID: 3 }, ...o }));
  it('réseau lu dans PowerInfo ; à sec seulement quand la dernière unité a brûlé', () => {
    expect(g({ FuelAmount: 0, FuelInventory: [] })).toMatchObject({ circuitId: 3, fuelAmount: 0 });
    expect(g({ FuelAmount: 0.4, FuelInventory: [{ Name: 'X', Amount: 0 }] }).fuelAmount).toBe(0.4);
    expect(g({ FuelAmount: 0.4, FuelInventory: [{ Name: 'X', Amount: 19 }] }).fuelAmount).toBe(19);
  });
});
