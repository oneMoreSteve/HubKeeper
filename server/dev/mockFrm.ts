/** Faux Ficsit Remote Monitoring : une usine plausible dont l'état évolue dans le temps. */

type Item = { Name: string; ClassName: string };
const IRON_ORE: Item = { Name: 'Minerai de fer', ClassName: 'Desc_OreIron_C' };
const IRON_INGOT: Item = { Name: 'Lingot de fer', ClassName: 'Desc_IronIngot_C' };
const IRON_PLATE: Item = { Name: 'Plaque de fer', ClassName: 'Desc_IronPlate_C' };
const IRON_ROD: Item = { Name: 'Tige de fer', ClassName: 'Desc_IronRod_C' };
const SCREW: Item = { Name: 'Vis', ClassName: 'Desc_IronScrew_C' };
const REINFORCED: Item = { Name: 'Plaque de fer renforcée', ClassName: 'Desc_IronPlateReinforced_C' };
const COPPER_ORE: Item = { Name: 'Minerai de cuivre', ClassName: 'Desc_OreCopper_C' };
const COPPER_INGOT: Item = { Name: 'Lingot de cuivre', ClassName: 'Desc_CopperIngot_C' };
const WIRE: Item = { Name: 'Fil', ClassName: 'Desc_Wire_C' };
const COAL: Item = { Name: 'Charbon', ClassName: 'Desc_Coal_C' };

interface MachineDef {
  id: string;
  cls: string;
  name: string;
  recipe: string;
  input: [Item, number][];
  output: [Item, number];
  circuit: number;
  mode: 'ok' | 'no_input' | 'output_full' | 'slow' | 'paused' | 'unconfigured';
  x: number;
  y: number;
}

const defs: MachineDef[] = [];
let n = 0;
const add = (cls: string, name: string, recipe: string, input: [Item, number][], output: [Item, number], circuit: number, mode: MachineDef['mode'], count: number) => {
  for (let i = 0; i < count; i++) {
    defs.push({ id: `${cls}_${2146000000 + n}`, cls, name, recipe, input, output, circuit, mode, x: -120000 + (n % 10) * 1800, y: -60000 + Math.floor(n / 10) * 1800 });
    n++;
  }
};
add('Build_SmelterMk1_C', 'Fonderie', 'Lingot de fer', [[IRON_ORE, 30]], [IRON_INGOT, 30], 0, 'ok', 8);
add('Build_SmelterMk1_C', 'Fonderie', 'Lingot de cuivre', [[COPPER_ORE, 30]], [COPPER_INGOT, 30], 0, 'ok', 3);
add('Build_SmelterMk1_C', 'Fonderie', 'Lingot de cuivre', [[COPPER_ORE, 30]], [COPPER_INGOT, 30], 0, 'no_input', 1);
add('Build_ConstructorMk1_C', 'Constructeur', 'Plaque de fer', [[IRON_INGOT, 30]], [IRON_PLATE, 20], 0, 'ok', 6);
add('Build_ConstructorMk1_C', 'Constructeur', 'Tige de fer', [[IRON_INGOT, 15]], [IRON_ROD, 15], 0, 'ok', 4);
add('Build_ConstructorMk1_C', 'Constructeur', 'Vis', [[IRON_ROD, 10]], [SCREW, 40], 0, 'output_full', 2);
add('Build_ConstructorMk1_C', 'Constructeur', 'Vis', [[IRON_ROD, 10]], [SCREW, 40], 0, 'ok', 2);
add('Build_ConstructorMk1_C', 'Constructeur', 'Fil', [[COPPER_INGOT, 15]], [WIRE, 30], 1, 'slow', 3);
add('Build_AssemblerMk1_C', 'Assembleur', 'Plaque de fer renforcée', [[IRON_PLATE, 30], [SCREW, 60]], [REINFORCED, 5], 0, 'ok', 3);
add('Build_AssemblerMk1_C', 'Assembleur', 'Plaque de fer renforcée', [[IRON_PLATE, 30], [SCREW, 60]], [REINFORCED, 5], 0, 'paused', 1);
add('Build_ConstructorMk1_C', 'Constructeur', '', [], [IRON_PLATE, 0], 1, 'unconfigured', 1);

const paused = new Set(defs.filter((d) => d.mode === 'paused').map((d) => d.id));
const switches = [
  { ID: 'Build_PowerSwitch_C_2147001', Name: 'Ligne cuivre', ClassName: 'Build_PowerSwitch_C', IsOn: true, Priority: undefined as number | undefined },
  { ID: 'Build_PriorityPowerSwitch_C_2147002', Name: 'Secours batteries', ClassName: 'Build_PriorityPowerSwitch_C', IsOn: true, Priority: 2 as number | undefined },
];
let fuseTrippedUntil = 0;
let coalFuel = 100;
const start = Date.now();

/** Boîte non orientée, comme FRM : largeur × longueur, décalée vers la sortie. */
const boxAt = (x: number, y: number, w: number, h: number, off = 0) => ({ min: { x: x - w / 2, y: y - h / 2 + off, z: 0 }, max: { x: x + w / 2, y: y + h / 2 + off, z: 850 } });
/** Convoyeurs : chaque machine d'une rangée vers celle du dessous (virage), un Mk.2, et un bout non relié. */
const beltDefs = () =>
  defs.slice(0, 20).map((d, i) => {
    const to = defs[i + 10];
    const open = i === 14;
    const y1 = d.y + 1800 - 500;
    const mid = d.y + 900;
    const dx = i === 3 ? 600 : 0;
    const mk = i % 4 === 1 ? 2 : 1;
    const pts = open ? [[d.x, d.y + 400], [d.x + 700, mid]] : [[d.x, d.y + 400], [d.x + dx, mid - 100], [d.x + dx, mid + 100], [d.x, y1]];
    const p = pts.map(([x, y]) => ({ x: x!, y: y!, z: 100 }));
    return { ID: `Build_ConveyorBeltMk${mk}_C_${i}`, Name: `Convoyeur Mk.${mk}`, ClassName: `Build_ConveyorBeltMk${mk}_C`, location: { x: d.x, y: d.y, z: 0, rotation: 0 }, SplineData: p, location0: p[0], location1: p[p.length - 1], Connected0: true, ConnectedTo0: d.id, Connected1: !open, ConnectedTo1: open ? 'None' : to!.id, ItemsPerMinute: 60 * mk };
  });

export function frmHandle(endpoint: string, data: Record<string, unknown> | undefined): { status: number; body: unknown } {
  const t = (Date.now() - start) / 1000;
  // toutes les 4 minutes, le réseau 1 disjoncte pendant 60 s ; le charbon baisse puis se recharge
  const fuseTripped = Date.now() < fuseTrippedUntil || (t % 240 > 150 && t % 240 < 210);
  coalFuel = Math.max(0, 100 - ((t % 600) / 600) * 120);

  switch (endpoint) {
    case 'getSessionInfo':
      return { status: 200, body: [{ SessionName: 'Usine LAN', PassedDays: 12, Hours: 14, Minutes: 30, IsDay: true, TotalPlayDuration: 48_000 + t, DayLength: 50, NightLength: 10 }] };
    case 'getPower':
      return {
        status: 200,
        body: [
          { CircuitGroupID: 0, PowerProduction: 286.5, PowerConsumed: 286.5, PowerCapacity: 450, PowerMaxConsumed: 310, BatteryInput: 0, BatteryOutput: 0, BatteryDifferential: 12.5, BatteryPercent: 64 + (t % 60) / 10, BatteryCapacity: 100, BatteryTimeEmpty: '00:00:00', BatteryTimeFull: '01:12:00', AssociatedCircuits: [0, 3], FuseTriggered: false },
          // Réseau 2 : vit sur ses batteries, qui se vident en 4 min (prévision « fusible dans ~N min »).
          (() => {
            const pct = Math.max(0, 60 - (t % 240) / 4);
            const left = (10 * pct) / 100 / 100 * 3600;
            const hh = (n: number) => String(Math.floor(n)).padStart(2, '0');
            return { CircuitGroupID: 2, PowerProduction: 40, PowerConsumed: 140, PowerCapacity: 40, PowerMaxConsumed: 140, BatteryInput: 0, BatteryOutput: 100, BatteryDifferential: -100, BatteryPercent: pct, BatteryCapacity: 10, BatteryTimeEmpty: `${hh(left / 3600)}:${hh((left % 3600) / 60)}:${hh(left % 60)}`, BatteryTimeFull: '00:00:00', AssociatedCircuits: [2], FuseTriggered: false };
          })(),
          { CircuitGroupID: 1, PowerProduction: fuseTripped ? 0 : 60, PowerConsumed: fuseTripped ? 0 : 60, PowerCapacity: 60, PowerMaxConsumed: 75, BatteryInput: 0, BatteryOutput: 0, BatteryDifferential: 0, BatteryPercent: 0, BatteryCapacity: 0, BatteryTimeEmpty: '00:00:00', BatteryTimeFull: '00:00:00', AssociatedCircuits: [1], FuseTriggered: fuseTripped },
        ],
      };
    case 'getGenerators': {
      const gens: unknown[] = [];
      for (let i = 0; i < 6; i++) gens.push({ ID: `Build_GeneratorCoal_C_${2147100 + i}`, Name: 'Générateur à charbon', ClassName: 'Build_GeneratorCoal_C', CircuitID: 0, CircuitGroupID: 0, BaseProd: 75, RegulatedDemandProd: coalFuel > 0 ? 47.75 : 0, IsFullBlast: false, CanStart: coalFuel > 0, IsPaused: false, ProductionCapacity: 75, PowerProductionPotential: 75, FuelAmount: Math.round(coalFuel * (i === 5 ? 0 : 1)), FuelResource: { Name: 'Charbon', ClassName: COAL.ClassName }, Supplement: { Name: 'Eau', Amount: 50, Capacity: 50, PercentFull: 100 }, NuclearWarning: 'None', location: { x: -100000 + i * 1000, y: -90000, z: 100, rotation: 90 } });
      for (let i = 0; i < 4; i++) gens.push({ ID: `Build_GeneratorBiomass_C_${2147200 + i}`, Name: 'Brûleur à biomasse', ClassName: 'Build_GeneratorBiomass_Automated_C', CircuitID: 1, CircuitGroupID: 1, BaseProd: 30, RegulatedDemandProd: fuseTripped ? 0 : 15, IsFullBlast: false, CanStart: true, IsPaused: false, ProductionCapacity: 30, PowerProductionPotential: 30, FuelAmount: 80 - i * 20, FuelResource: { Name: 'Biomasse solide', ClassName: 'Desc_Biofuel_C' }, NuclearWarning: 'None', location: { x: -80000 + i * 1000, y: -90000, z: 100, rotation: 0 } });
      return { status: 200, body: gens };
    }
    case 'getFactory':
    case 'getConstructor':
    case 'getSmelter':
    case 'getAssembler': {
      const list = defs
        .filter((d) => endpoint === 'getFactory' || d.cls.toLowerCase().includes(endpoint.slice(3).toLowerCase()))
        .map((d) => {
          const isPaused = paused.has(d.id);
          const noPower = d.circuit === 1 && fuseTripped;
          const producing = !isPaused && !noPower && d.mode !== 'no_input' && d.mode !== 'output_full' && d.mode !== 'unconfigured';
          const pct = !producing ? 0 : d.mode === 'slow' ? 35 : 100;
          const inputs = d.input.map(([it, per]) => ({ Name: it.Name, ClassName: it.ClassName, Amount: per, CurrentConsumed: (per * pct) / 100, MaxConsumed: per, ConsPercent: pct }));
          const inv = d.input.map(([it, per]) => ({ Name: it.Name, ClassName: it.ClassName, Amount: d.mode === 'no_input' ? 0 : d.mode === 'slow' ? per : per * 5, MaxAmount: per * 4 }));
          const outInv = [{ Name: d.output[0].Name, ClassName: d.output[0].ClassName, Amount: d.mode === 'output_full' ? 100 : 12, MaxAmount: 100 }];
          return {
            ID: d.id, Name: d.name, ClassName: d.cls, location: { x: d.x, y: d.y, z: 0, rotation: 90 }, BoundingBox: boxAt(d.x, d.y, ...(/Smelter/.test(d.cls) ? [510, 1000] : /Assembler/.test(d.cls) ? [900, 1600] : [800, 1000]) as [number, number]),
            Recipe: d.recipe, RecipeClassName: d.recipe ? `Recipe_${d.output[0].ClassName}` : '',
            production: d.mode === 'unconfigured' ? [] : [{ Name: d.output[0].Name, ClassName: d.output[0].ClassName, Amount: d.output[1], CurrentProd: (d.output[1] * pct) / 100, MaxProd: d.output[1], ProdPercent: pct }],
            ingredients: inputs, InputInventory: inv, OutputInventory: d.mode === 'unconfigured' ? [] : outInv,
            ManuSpeed: 100, Somersloops: 0, PowerShards: 0, IsConfigured: d.mode !== 'unconfigured', IsProducing: producing, IsPaused: isPaused,
            PowerInfo: { CircuitGroupID: d.circuit, CircuitID: d.circuit, FuseTriggered: noPower, PowerConsumed: producing ? 4 : 0.1, MaxPowerConsumed: 4 },
          };
        });
      return { status: 200, body: list };
    }
    case 'getProdStats':
      return {
        status: 200,
        body: [
          { Name: IRON_INGOT.Name, ClassName: IRON_INGOT.ClassName, ProdPerMin: 'P:240.0/min - C: 240.0/min', ProdPercent: 100, ConsPercent: 100, CurrentProd: 240, MaxProd: 240, CurrentConsumed: 240, MaxConsumed: 240, Type: 'Belt' },
          { Name: IRON_PLATE.Name, ClassName: IRON_PLATE.ClassName, ProdPerMin: 'P:120.0/min - C: 90.0/min', ProdPercent: 100, ConsPercent: 100, CurrentProd: 120, MaxProd: 120, CurrentConsumed: 90, MaxConsumed: 90, Type: 'Belt' },
          { Name: SCREW.Name, ClassName: SCREW.ClassName, ProdPerMin: 'P:80.0/min - C: 180.0/min', ProdPercent: 50, ConsPercent: 44, CurrentProd: 80, MaxProd: 160, CurrentConsumed: 80, MaxConsumed: 180, Type: 'Belt' },
          { Name: WIRE.Name, ClassName: WIRE.ClassName, ProdPerMin: 'P:31.5/min - C: 0.0/min', ProdPercent: 35, ConsPercent: 0, CurrentProd: fuseTripped ? 0 : 31.5, MaxProd: 90, CurrentConsumed: 0, MaxConsumed: 0, Type: 'Belt' },
          { Name: COPPER_INGOT.Name, ClassName: COPPER_INGOT.ClassName, ProdPerMin: 'P:90.0/min - C: 45.0/min', ProdPercent: 75, ConsPercent: 100, CurrentProd: 90, MaxProd: 120, CurrentConsumed: 45, MaxConsumed: 45, Type: 'Belt' },
        ],
      };
    case 'getPlayer': {
      // Alex tourne en rond (≈ 40 m de rayon, un tour par minute) pour voir la carte en direct.
      const a = (Date.now() / 60_000) * 2 * Math.PI;
      // Léa s'éloigne jusqu'à ≈ 1,5 km puis revient (3 min) : cadrage automatique et flèche au bord de la carte.
      const leaTrip = Math.max(0, Math.sin((Date.now() / 180_000) * 2 * Math.PI)) * 150_000;
      return { status: 200, body: [
        { ID: 'Char_Player_C_1', Name: 'Alex', ClassName: 'Char_Player_C', Online: true, PlayerHP: 100, Dead: false, location: { x: -118000 + Math.cos(a) * 4000, y: -58000 + Math.sin(a) * 4000, z: 400, rotation: (((Math.atan2(-Math.sin(a), -Math.cos(a)) * 180) / Math.PI) + 360) % 360 } },
        { ID: 'Char_Player_C_2', Name: 'Léa', ClassName: 'Char_Player_C', Online: true, PlayerHP: 72, Dead: false, location: { x: -95000 + leaTrip, y: -88000, z: 120, rotation: 200 } },
        { ID: 'Char_Player_C_3', Name: 'Max', ClassName: 'Char_Player_C', Online: false, PlayerHP: 100, Dead: false, location: { x: 0, y: 0, z: 0, rotation: 0 } },
      ] };
    }
    case 'getSwitches':
      return { status: 200, body: switches };
    case 'setEnabled': {
      const id = String(data?.ID ?? '');
      if (!defs.some((d) => d.id === id)) return { status: 404, body: { errorCode: 'not_found', errorMessage: 'Buildable introuvable' } };
      if (data?.status) paused.delete(id); else paused.add(id);
      return { status: 200, body: [{ ID: id, Status: Boolean(data?.status) }] };
    }
    case 'setSwitches': {
      const sw = switches.find((s) => s.ID === data?.ID);
      if (!sw) return { status: 404, body: { errorCode: 'not_found', errorMessage: 'Interrupteur introuvable' } };
      if (typeof data?.status === 'boolean') sw.IsOn = data.status;
      if (typeof data?.priority === 'number') sw.Priority = data.priority;
      if (typeof data?.name === 'string') sw.Name = data.name;
      if (sw.ID.includes('Priority') && sw.IsOn === false) fuseTrippedUntil = 0;
      return { status: 200, body: [{ ID: sw.ID, Name: sw.Name, Status: sw.IsOn, Priority: sw.Priority }] };
    }
    case 'sendChatMessage':
      return { status: 200, body: { IsSent: true, Message: String(data?.message ?? '') } };
    case 'createPing':
      return { status: 200, body: { IsSent: true, x: Number(data?.x ?? 0), y: Number(data?.y ?? 0), z: Number(data?.z ?? 0) } };
    default:
      return frmHandleV4(endpoint, t) ?? { status: 404, body: { errorCode: 'unknown_endpoint', errorMessage: `Endpoint FRM inconnu : ${endpoint}` } };
  }
}

// ---------------------------------------------------------------- données V4 (objectifs, stocks, logistique…)
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const PURITIES = ['Impure', 'Normal', 'Pure'];
const NODE_TYPES: [string, string][] = [
  ['Minerai de fer', 'Desc_OreIron_C'],
  ['Minerai de cuivre', 'Desc_OreCopper_C'],
  ['Calcaire', 'Desc_Stone_C'],
  ['Charbon', 'Desc_Coal_C'],
  ['Pétrole brut', 'Desc_LiquidOil_C'],
  ['Quartz brut', 'Desc_RawQuartz_C'],
  ['Caterium', 'Desc_OreGold_C'],
  ['Soufre', 'Desc_Sulfur_C'],
];
const extractorDefs = [
  { id: 'Build_MinerMk1_C_2148000001', res: 0, x: -121500, y: -62500, mode: 'ok' },
  { id: 'Build_MinerMk1_C_2148000002', res: 0, x: -118900, y: -63800, mode: 'ok' },
  { id: 'Build_MinerMk2_C_2148000003', res: 0, x: -116000, y: -64500, mode: 'ok' },
  { id: 'Build_MinerMk1_C_2148000004', res: 1, x: -104000, y: -63000, mode: 'output_full' },
  { id: 'Build_MinerMk1_C_2148000005', res: 1, x: -101500, y: -61800, mode: 'ok' },
  { id: 'Build_MinerMk1_C_2148000006', res: 2, x: -125000, y: -52000, mode: 'ok' },
  { id: 'Build_MinerMk1_C_2148000007', res: 3, x: -98000, y: -88000, mode: 'ok' },
  { id: 'Build_MinerMk1_C_2148000008', res: 3, x: -96500, y: -89500, mode: 'paused' },
];
const resourceNodes = (() => {
  const nodes: unknown[] = [];
  extractorDefs.forEach((e, i) => nodes.push({ ID: `BP_ResourceNode_${1000 + i}`, Name: NODE_TYPES[e.res]![0], ClassName: NODE_TYPES[e.res]![1], Purity: PURITIES[(i * 2) % 3], ResourceForm: 'Solid', NodeType: 'Node', Exploited: true, features: { geometry: { coordinates: { x: e.x + 120, y: e.y - 80, z: 0 } } } }));
  for (let i = 0; i < 160; i++) {
    const t = NODE_TYPES[Math.floor(rnd() * NODE_TYPES.length)]!;
    nodes.push({ ID: `BP_ResourceNode_${2000 + i}`, Name: t[0], ClassName: t[1], Purity: PURITIES[Math.floor(rnd() * 3)], ResourceForm: t[1] === 'Desc_LiquidOil_C' ? 'Liquid' : 'Solid', NodeType: 'Node', Exploited: false, features: { geometry: { coordinates: { x: -300000 + rnd() * 700000, y: -340000 + rnd() * 680000, z: 0 } } } });
  }
  return nodes;
})();
const storage = [
  { ID: 'Build_StorageContainerMk1_C_1', Name: 'Conteneur fer', x: -110000, y: -45000, slots: 24, items: [[IRON_PLATE, 1800], [IRON_ROD, 900]] },
  { ID: 'Build_StorageContainerMk1_C_2', Name: 'Conteneur vis', x: -108500, y: -45000, slots: 24, items: [[SCREW, 11200]] },
  { ID: 'Build_StorageContainerMk2_C_3', Name: 'Conteneur renforcé', x: -107000, y: -45000, slots: 48, items: [[REINFORCED, 312], [IRON_PLATE, 400]] },
  { ID: 'Build_StorageContainerMk1_C_4', Name: 'Conteneur cuivre', x: -103000, y: -47000, slots: 24, items: [[COPPER_INGOT, 2600], [WIRE, 4500]] },
  { ID: 'Build_StorageContainerMk1_C_5', Name: 'Conteneur charbon', x: -97000, y: -86000, slots: 24, items: [[COAL, 2350]] },
  { ID: 'Build_StorageContainerMk1_C_6', Name: 'Tri divers', x: -112000, y: -44000, slots: 24, items: [] as [Item, number][] },
] as { ID: string; Name: string; x: number; y: number; slots: number; items: [Item, number][] }[];
const STACK: Record<string, number> = { Desc_IronPlate_C: 200, Desc_IronRod_C: 200, Desc_IronScrew_C: 500, Desc_IronPlateReinforced_C: 100, Desc_CopperIngot_C: 100, Desc_Wire_C: 500, Desc_Coal_C: 100 };
const depot: [Item, number, number][] = [[IRON_PLATE, 3000, 3000], [REINFORCED, 140, 500], [SCREW, 4100, 5000], [WIRE, 900, 5000], [COPPER_INGOT, 1200, 3000]];
const MODULAR: Item = { Name: 'Cadre modulaire', ClassName: 'Desc_ModularFrame_C' };
const ROTOR: Item = { Name: 'Rotor', ClassName: 'Desc_Rotor_C' };
const SMART: Item = { Name: 'Placage intelligent', ClassName: 'Desc_SpaceElevatorPart_1_C' };
const cost = (it: Item, total: number, remaining: number) => ({ Name: it.Name, ClassName: it.ClassName, Amount: total - remaining, MaxAmount: 100, TotalCost: total, RemainingCost: remaining });
const schematics = [
  ...['Plateforme HUB', 'Énergie de base', 'Logistique de base', 'Manipulation des matériaux'].map((n, i) => ({ ID: `Schematic_1-${i + 1}_C`, Name: n, TechTier: 1, Type: 'Milestone', Purchased: true, Locked: false, Cost: [] })),
  ...['Pièces avancées', 'Stockage', 'Gestion de la base'].map((n, i) => ({ ID: `Schematic_2-${i + 1}_C`, Name: n, TechTier: 2, Type: 'Milestone', Purchased: true, Locked: false, Cost: [] })),
  { ID: 'Schematic_3-1_C', Name: 'Énergie au charbon', TechTier: 3, Type: 'Milestone', Purchased: true, Locked: false, Cost: [] },
  { ID: 'Schematic_3-2_C', Name: 'Infrastructure de véhicules', TechTier: 3, Type: 'Milestone', Purchased: false, Locked: false, Cost: [cost(MODULAR, 25, 25), cost(ROTOR, 100, 60), cost(REINFORCED, 100, 0)] },
  { ID: 'Schematic_3-3_C', Name: 'Production de base d’acier', TechTier: 3, Type: 'Milestone', Purchased: false, Locked: false, Cost: [cost(MODULAR, 50, 50), cost(ROTOR, 150, 150), { ...cost(WIRE, 1000, 1000) }] },
  { ID: 'Schematic_4-1_C', Name: 'Logistique avancée', TechTier: 4, Type: 'Milestone', Purchased: false, Locked: true, Cost: [] },
  ...['Vis coulées', 'Fil de cuivre', 'Plaque de fer collée'].map((n, i) => ({ ID: `Schematic_Alt_${i}_C`, Name: `Alternative : ${n}`, TechTier: 0, Type: 'Alternate', Purchased: i === 0, Locked: false, Cost: [] })),
  ...['Caterium', 'Quartz', 'Soufre', 'Mycélium'].map((n, i) => ({ ID: `Schematic_MAM_${i}_C`, Name: `M.A.M. : ${n}`, TechTier: 0, Type: 'M.A.M.', Purchased: i < 2, Locked: false, Cost: [] })),
];
const trains = [
  { ID: 'BP_Train_C_1', Name: 'Navette fer', stations: ['Mine de fer', 'Usine centrale'] },
  { ID: 'BP_Train_C_2', Name: 'Train cuivre', stations: ['Mine de cuivre', 'Usine centrale'] },
];
const stationPos: Record<string, [number, number]> = { 'Mine de fer': [-200000, -40000], 'Usine centrale': [-110000, -40000], 'Mine de cuivre': [-60000, 40000] };
const chatLog: { TimeStamp: number; Sender: string; Type: string; Message: string }[] = [
  { TimeStamp: Math.floor(start / 1000) - 3600, Sender: 'NONAME', Type: 'Ada', Message: 'Palier « Énergie au charbon » terminé.' },
  { TimeStamp: Math.floor(start / 1000) - 1800, Sender: 'Alex', Type: 'Player', Message: 'Je m’occupe du train de cuivre' },
  { TimeStamp: Math.floor(start / 1000) - 600, Sender: 'Léa', Type: 'Player', Message: 'Il manque des rotors pour le palier 3-2' },
];
const lines = ['On repart sur les vis ?', 'Fusible ok', 'Je pose des conteneurs', 'Le charbon baisse'];

export function frmHandleV4(endpoint: string, t: number): { status: number; body: unknown } | null {
  switch (endpoint) {
    case 'getHUBTerminal': {
      const active = schematics.find((s) => s.ID === 'Schematic_3-2_C')!;
      return { status: 200, body: [{ ID: 'Build_HubTerminal_C_1', Name: 'Terminal du HUB', ClassName: 'Build_HubTerminal_C', location: { x: -114000, y: -48000, z: 0 }, HasActiveMilestone: true, ActiveMilestone: { ...active, ClassName: active.ID }, ShipDock: true, ShipReturn: '00:00:00', SchName: active.Name }] };
    }
    case 'getSchematics':
      return { status: 200, body: schematics.map((s) => ({ ...s, ClassName: s.ID, DepLocked: false, Recipes: [] })) };
    case 'getSpaceElevator':
      return { status: 200, body: [{ ID: 'Build_SpaceElevator_C_1', Name: 'Ascenseur spatial', ClassName: 'Build_SpaceElevator_C', location: { x: -116000, y: -50000, z: 0 }, CurrentPhase: [cost(SMART, 1000, 640)], FullyUpgraded: false, UpgradeReady: false }] };
    case 'getCloudInv':
      return { status: 200, body: depot.map(([it, a, l]) => ({ Name: it.Name, ClassName: it.ClassName, Amount: a, MaxAmount: STACK[it.ClassName] ?? 100, Limit: l })) };
    case 'getStorageInv':
      return {
        status: 200,
        body: storage.map((c) => {
          const inv = c.items.map(([it, a]) => ({ Name: it.Name, ClassName: it.ClassName, Amount: a, MaxAmount: STACK[it.ClassName] ?? 100 }));
          const used = c.items.reduce((n, [it, a]) => n + Math.ceil(a / (STACK[it.ClassName] ?? 100)), 0);
          return { ID: c.ID, Name: c.Name, ClassName: c.ID.replace(/_\d+$/, ''), location: { x: c.x, y: c.y, z: 0, rotation: 0 }, BoundingBox: boxAt(c.x, c.y, 500, 1100), Inventory: inv, Slots: c.slots, SlotsUsed: Math.min(c.slots, used) };
        }),
      };
    case 'getWorldInv': {
      const tot = new Map<string, { Name: string; ClassName: string; Amount: number }>();
      for (const c of storage) for (const [it, a] of c.items) tot.set(it.ClassName, { Name: it.Name, ClassName: it.ClassName, Amount: (tot.get(it.ClassName)?.Amount ?? 0) + a });
      return { status: 200, body: [...tot.values()].map((x) => ({ ...x, MaxAmount: STACK[x.ClassName] ?? 100 })) };
    }
    case 'getTrains':
      return {
        status: 200,
        body: trains.map((tr, i) => {
          const [a, b] = tr.stations.map((s) => stationPos[s]!) as [[number, number], [number, number]];
          const phase = ((t / 120 + i * 0.4) % 2 + 2) % 2;
          const f = phase < 1 ? phase : 2 - phase;
          const stuck = i === 1 && t % 300 > 200;
          return {
            ID: tr.ID, Name: tr.Name, ClassName: 'BP_Train_C', location: { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z: 0 },
            ForwardSpeed: stuck ? 0 : 118, ThrottlePercent: stuck ? 0 : 100, TrainStation: phase < 1 ? tr.stations[1] : tr.stations[0],
            Derailed: i === 1 && t % 300 > 200, PendingDerail: false, Status: 'Self-Driving',
            TimeTable: tr.stations.map((s) => ({ StationName: s })), TimeTableIndex: phase < 1 ? 1 : 0,
            SelfDriving: stuck ? 'SDLE_LongWaitAtSignal' : 'SDLE_NoError', Docking: 'TDS_None', Path: 'PDE_NoError',
            PayloadMass: 40000 + i * 10000, MaxPayloadMass: 70000,
          };
        }),
      };
    case 'getTrainStation':
      return { status: 200, body: Object.entries(stationPos).map(([n, [x, y]], i) => ({ ID: `Build_TrainStation_C_${i}`, Name: n, ClassName: 'Build_TrainStation_C', location: { x, y, z: 0 }, TransferRate: i === 1 ? 2.4 : 0, InflowRate: 0, OutflowRate: 0, CargoInventory: [{}, {}] })) };
    case 'getDrone':
      return { status: 200, body: [{ ID: 'BP_DroneTransport_C_1', Name: 'Drone', ClassName: 'BP_DroneTransport_C', HomeStation: 'Base charbon', PairedStation: 'Usine centrale', CurrentDestination: 'Usine centrale', FlyingSpeed: 162, CurrentFlyingMode: 'Travelling', location: { x: -100000, y: -70000, z: 3000 } }] };
    case 'getDroneStation':
      return {
        status: 200,
        body: [
          { ID: 'Build_DroneStation_C_1', Name: 'Base charbon', ClassName: 'Build_DroneStation_C', location: { x: -97500, y: -87000, z: 0 }, PairedStation: 'Usine centrale', DroneStatus: 'En Route', AvgRndTrip: '00:01:52', AvgIncRate: 0, AvgOutRate: 180, FuelInventory: [{ Name: 'Batterie', ClassName: 'Desc_Battery_C', Amount: 34, MaxAmount: 100 }] },
          { ID: 'Build_DroneStation_C_2', Name: 'Avant-poste quartz', ClassName: 'Build_DroneStation_C', location: { x: 60000, y: 150000, z: 0 }, PairedStation: 'None', DroneStatus: 'Not Enough Fuel', AvgRndTrip: '00:00:00', AvgIncRate: 0, AvgOutRate: 0, FuelInventory: [] },
        ],
      };
    case 'getVehicles':
      return {
        status: 200,
        body: [
          { ID: 'BP_Truck_C_1', Name: 'Camion', ClassName: 'BP_Truck_C', location: { x: -140000 + (t * 40) % 30000, y: -30000, z: 0 }, LocationSource: 'Autopilot', PathName: 'Calcaire → Usine centrale', NextStop: 'Usine centrale', AutoPilotStatus: 'None', Driver: '', ForwardSpeed: 54, Autopilot: true, HasFuel: true, FuelInventory: [{ Name: 'Biomasse solide', ClassName: 'Desc_Biofuel_C', Amount: 48, MaxAmount: 200 }] },
          { ID: 'BP_Tractor_C_2', Name: 'Tracteur', ClassName: 'BP_Tractor_C', location: { x: -90000, y: -20000, z: 0 }, LocationSource: 'Autopilot', PathName: 'Soufre → Usine centrale', NextStop: 'Soufre', AutoPilotStatus: 'No Fuel', Driver: '', ForwardSpeed: 0, Autopilot: true, HasFuel: false, FuelInventory: [] },
          { ID: 'BP_Explorer_C_3', Name: 'Explorateur', ClassName: 'BP_Explorer_C', location: { x: -118000, y: -58500, z: 0 }, LocationSource: 'Actor', PathName: '', NextStop: '', AutoPilotStatus: 'None', Driver: 'Alex', ForwardSpeed: 0, Autopilot: false, HasFuel: true, FuelInventory: [] },
        ],
      };
    case 'getTruckStation':
      return { status: 200, body: [{ ID: 'Build_TruckStation_C_1', Name: 'Usine centrale', ClassName: 'Build_TruckStation_C', location: { x: -112000, y: -30000, z: 0 }, DockVehicleCount: 0, LoadMode: 'Unload', StationStatus: 'Idle', TransferRate: 0, MaxTransferRate: 2 }] };
    case 'getExtractor':
      return {
        status: 200,
        body: extractorDefs.map((e) => {
          const [name, cls] = NODE_TYPES[e.res]!;
          const mk2 = e.id.includes('Mk2');
          const max = (mk2 ? 120 : 60) * (e.res === 0 && !mk2 ? 2 : 1);
          const producing = e.mode === 'ok';
          return { ID: e.id, Name: mk2 ? 'Foreuse Mk.2' : 'Foreuse Mk.1', ClassName: e.id.replace(/_\d+$/, ''), location: { x: e.x, y: e.y, z: 0, rotation: 60 }, BoundingBox: boxAt(e.x, e.y, 600, 1400, 200), Recipe: name, RecipeClassName: cls, production: [{ Name: name, ClassName: cls, Amount: 1, CurrentProd: producing ? max : 0, MaxProd: max, ProdPercent: producing ? 100 : 0 }], ManuSpeed: 100, IsConfigured: true, IsProducing: producing, IsPaused: e.mode === 'paused', PowerInfo: { CircuitGroupID: 0, CircuitID: 0, PowerConsumed: producing ? 5 : 0 } };
        }),
      };
    case 'getBelts':
      return { status: 200, body: beltDefs() };
    case 'getSplitterMerger':
      return { status: 200, body: [{ ID: 'Build_ConveyorAttachmentSplitter_C_1', Name: 'Séparateur de convoyeur', ClassName: 'Build_ConveyorAttachmentSplitter_C', location: { x: -118900, y: -62000, z: 0, rotation: 90 }, BoundingBox: boxAt(-118900, -62000, 400, 400) }] };
    case 'getCables':
      // Un réseau = une chaîne de câbles entre ses machines.
      return { status: 200, body: defs.flatMap((d, i) => {
        const next = defs.slice(i + 1).find((x) => x.circuit === d.circuit);
        return next ? [{ ID: `Build_PowerLine_C_${i}`, Name: 'Câble', ClassName: 'Build_PowerLine_C', location0: { x: d.x, y: d.y, z: 300 }, location1: { x: next.x, y: next.y, z: 300 } }] : [];
      }) };
    case 'getLifts':
    case 'getPipes':
    case 'getTrainRails':
    case 'getHypertube':
      return { status: 200, body: [] };
    case 'getResourceNode':
      return { status: 200, body: resourceNodes };
    case 'getPowerSlug': {
      // La limace sur le chemin de Alex disparaît une partie du temps : elle est « ramassée » quand il passe.
      const slugs = [
        { ID: 'BP_Crystal_C_1', Name: 'Power Slug', ClassName: 'BP_Crystal_C', location: { x: -114500, y: -58000, z: 300 } },
        { ID: 'BP_Crystal_C_2', Name: 'Power Slug', ClassName: 'BP_Crystal_C', location: { x: -101000, y: -70000, z: 900 } },
        { ID: 'BP_Crystal_mk2_C_1', Name: 'Power Slug', ClassName: 'BP_Crystal_mk2_C', location: { x: -130000, y: -40000, z: 2000 } },
        { ID: 'BP_Crystal_mk3_C_1', Name: 'Power Slug', ClassName: 'BP_Crystal_mk3_C', location: { x: -84000, y: -96000, z: 3000 } },
      ];
      return { status: 200, body: t % 240 < 120 ? slugs : slugs.slice(1) };
    }
    case 'getArtifacts':
      return { status: 200, body: [
        { ID: 'BP_WAT1_C_1', Name: 'Somersloop', ClassName: 'BP_WAT1_C', location: { x: -126000, y: -75000, z: 500 } },
        { ID: 'BP_WAT2_C_1', Name: 'Mercer Sphere', ClassName: 'BP_WAT2_C', location: { x: -105000, y: -45000, z: 500 } },
        { ID: 'BP_WAT2_C_2', Name: 'Mercer Sphere', ClassName: 'BP_WAT2_C', location: { x: -90000, y: -62000, z: 500 } },
      ] };
    case 'getDropPod':
      return { status: 200, body: [
        { ID: 'BP_DropPod1_1', location: { x: -122000, y: -66000, z: 600 }, Opened: false, Looted: false, CostType: 'Item', RequiredItem: { Name: IRON_PLATE.Name, ClassName: IRON_PLATE.ClassName, Amount: 20, MaxAmount: 200 }, RequiredPower: 0 },
        { ID: 'BP_DropPod2_1', location: { x: -98000, y: -52000, z: 600 }, Opened: false, Looted: false, CostType: 'Item', RequiredItem: { Name: 'Modular Frame', ClassName: 'Desc_ModularFrame_C', Amount: 5, MaxAmount: 50 }, RequiredPower: 0 },
        { ID: 'BP_DropPod3_1', location: { x: -135000, y: -60000, z: 600 }, Opened: false, Looted: false, CostType: 'Power', RequiredPower: 25 },
        { ID: 'BP_DropPod4_1', location: { x: -110000, y: -82000, z: 600 }, Opened: true, Looted: true, CostType: 'None', RequiredPower: 0 },
      ] };
    case 'getChatMessages': {
      const n = Math.floor(t / 180);
      while (chatLog.length < 3 + n) chatLog.push({ TimeStamp: Math.floor(Date.now() / 1000), Sender: chatLog.length % 2 ? 'Léa' : 'Alex', Type: 'Player', Message: lines[chatLog.length % lines.length]! });
      return { status: 200, body: chatLog.map((c) => ({ ...c, ServerTimeStamp: 0, Color: { R: 1, G: 1, B: 1, A: 1 } })) };
    }
    default:
      return null;
  }
}
