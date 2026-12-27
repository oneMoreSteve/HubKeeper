import { classifyMachine } from './faults.js';
import { forecastCircuit } from './power.js';
import type {
  CircuitView,
  FrmFactory,
  FrmGenerator,
  FrmPlayer,
  FrmPower,
  FrmProdStat,
  FrmSwitch,
  GeneratorView,
  MachineView,
  PlayerView,
  ProdStatView,
  SwitchView,
} from './types.js';

const loc = (l?: { x?: number; y?: number; z?: number }) => (l && (l.x !== undefined || l.y !== undefined) ? { x: l.x ?? 0, y: l.y ?? 0, z: l.z ?? 0 } : null);

export { classifyMachine };

export function toMachineView(m: FrmFactory, c: ReturnType<typeof classifyMachine> = classifyMachine(m)): MachineView {
  const { problems, efficiency } = c;
  return {
    id: m.ID,
    name: m.Name,
    className: m.ClassName,
    recipe: m.Recipe,
    product: m.production[0]?.Name ?? m.Recipe,
    efficiency,
    isProducing: m.IsProducing,
    isPaused: m.IsPaused,
    isConfigured: m.IsConfigured,
    problems,
    powerConsumed: m.PowerInfo?.PowerConsumed ?? 0,
    circuitGroupId: m.PowerInfo?.CircuitGroupID ?? -1,
    ...(m.PowerInfo?.FuseTriggered ? { fuse: true } : {}),
    speed: m.ManuSpeed,
    somersloops: m.Somersloops,
    powerShards: m.PowerShards,
    inputs: m.ingredients.map((ing) => {
      const stock = m.InputInventory.find((i) => i.ClassName === ing.ClassName || i.Name === ing.Name);
      return { name: ing.Name, className: ing.ClassName || undefined, amount: stock?.Amount ?? 0, need: ing.Amount, max: stock?.MaxAmount ?? 0, consumedPerMin: ing.CurrentConsumed ?? 0, maxPerMin: ing.MaxConsumed ?? 0 };
    }),
    outputs: m.production.map((p) => {
      const stock = m.OutputInventory.find((i) => i.ClassName === p.ClassName || i.Name === p.Name);
      return { name: p.Name, className: p.ClassName || undefined, amount: stock?.Amount ?? 0, max: stock?.MaxAmount ?? 0, producedPerMin: p.CurrentProd ?? 0, maxPerMin: p.MaxProd ?? 0 };
    }),
    location: loc(m.location),
  };
}

export function toCircuitView(p: FrmPower): CircuitView {
  const c: CircuitView = {
    groupId: p.CircuitGroupID,
    circuits: p.AssociatedCircuits,
    production: p.PowerProduction,
    consumed: p.PowerConsumed,
    capacity: p.PowerCapacity,
    maxConsumed: p.PowerMaxConsumed,
    fuseTriggered: p.FuseTriggered,
    battery:
      p.BatteryCapacity > 0
        ? { percent: p.BatteryPercent, capacity: p.BatteryCapacity, differential: p.BatteryDifferential, timeEmpty: p.BatteryTimeEmpty, timeFull: p.BatteryTimeFull }
        : null,
  };
  return { ...c, forecast: forecastCircuit(c) };
}

export function generatorType(className: string): GeneratorView['type'] {
  const c = className.toLowerCase();
  if (c.includes('biomass')) return 'biomass';
  if (c.includes('coal')) return 'coal';
  if (c.includes('fuel')) return 'fuel';
  if (c.includes('nuclear')) return 'nuclear';
  if (c.includes('geothermal')) return 'geothermal';
  return 'other';
}

/** Formes de carburant renvoyées par FuelResource (pas des noms d'objet). */
const FUEL_FORMS = new Set(['Solid', 'Liquid', 'Gas', 'Heat', 'Invalid', 'None', '']);

function fuelName(g: FrmGenerator): string {
  const stocked = g.FuelInventory?.find((i) => i.Amount > 0) ?? g.FuelInventory?.[0];
  if (stocked?.Name) return stocked.Name;
  const f = g.FuelResource as unknown;
  if (typeof f === 'string') return FUEL_FORMS.has(f) ? '' : f;
  if (f && typeof f === 'object' && 'Name' in f) return String((f as { Name: unknown }).Name ?? '');
  return '';
}

export function toGeneratorView(g: FrmGenerator): GeneratorView {
  return {
    id: g.ID,
    name: g.Name,
    className: g.ClassName,
    type: generatorType(g.ClassName),
    circuitId: g.CircuitGroupID ?? g.PowerInfo?.CircuitGroupID ?? g.CircuitID,
    producing: g.RegulatedDemandProd || g.BaseProd,
    capacity: g.PowerProductionPotential || g.ProductionCapacity,
    fuelAmount: g.FuelInventory && g.FuelInventory.length > 0 ? g.FuelInventory.reduce((n, i) => n + i.Amount, 0) || g.FuelAmount : g.FuelAmount, // réserve vide : reste l'unité en train de brûler
    fuelName: fuelName(g),
    canStart: g.CanStart,
    isPaused: g.IsPaused,
    fullBlast: g.IsFullBlast,
    supplementPercent: g.Supplement && g.Supplement.Capacity ? (g.Supplement.PercentFull ?? (g.Supplement.Amount ?? 0) / g.Supplement.Capacity * 100) : null,
    nuclearWarning: g.NuclearWarning,
    location: loc(g.location),
  };
}

export function toProdStatView(s: FrmProdStat): ProdStatView {
  return {
    name: s.Name,
    className: s.ClassName,
    type: s.Type,
    currentProd: s.CurrentProd,
    maxProd: s.MaxProd,
    currentConsumed: s.CurrentConsumed,
    maxConsumed: s.MaxConsumed,
    prodPercent: s.ProdPercent,
    consPercent: s.ConsPercent,
    net: Math.round((s.CurrentProd - s.CurrentConsumed) * 10) / 10,
  };
}

export function toPlayerView(p: FrmPlayer): PlayerView {
  const rot = (p.location as { rotation?: unknown } | undefined)?.rotation;
  return { id: p.ID, name: p.Name || 'Pionnier', online: p.Online, hp: p.PlayerHP, location: loc(p.location), heading: typeof rot === 'number' && Number.isFinite(rot) ? rot : null, ...(p.Dead ? { dead: true } : {}) };
}

export function toSwitchView(s: FrmSwitch): SwitchView {
  return {
    id: s.ID,
    name: s.Name || s.SwitchTag || s.ID,
    isOn: s.IsOn ?? s.Status ?? false,
    priority: s.Priority ?? null,
    isPrioritySwitch: s.ClassName.toLowerCase().includes('priority') || s.Priority !== undefined,
  };
}
