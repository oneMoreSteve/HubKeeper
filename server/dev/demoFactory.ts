/**
 * A larger, tidier factory for screenshots and demos: MOCK_DEMO=1 npm run mock.
 * Only what differs from mockFrm.ts is here. Everything is invented; units are the game's (cm, y points south).
 */
type P = [number, number];
interface Item { Name: string; ClassName: string }
const it = (Name: string, cls: string): Item => ({ Name, ClassName: `Desc_${cls}_C` });
const I = {
  ironOre: it('Iron Ore', 'OreIron'), iron: it('Iron Ingot', 'IronIngot'), plate: it('Iron Plate', 'IronPlate'), rod: it('Iron Rod', 'IronRod'), screw: it('Screws', 'IronScrew'),
  rip: it('Reinforced Iron Plate', 'IronPlateReinforced'), rotor: it('Rotor', 'Rotor'), frame: it('Modular Frame', 'ModularFrame'), copperOre: it('Copper Ore', 'OreCopper'),
  copper: it('Copper Ingot', 'CopperIngot'), wire: it('Wire', 'Wire'), cable: it('Cable', 'Cable'), coal: it('Coal', 'Coal'), steel: it('Steel Ingot', 'SteelIngot'), beam: it('Steel Beam', 'SteelPlate'),
  pipe: it('Steel Pipe', 'SteelPipe'), stone: it('Limestone', 'Stone'), concrete: it('Concrete', 'Cement'), encased: it('Encased Industrial Beam', 'SteelPlateReinforced'), stator: it('Stator', 'Stator'),
  motor: it('Motor', 'Motor'), oil: it('Crude Oil', 'LiquidOil'), plastic: it('Plastic', 'Plastic'), rubber: it('Rubber', 'Rubber'), fuel: it('Fuel', 'LiquidFuel'),
};
type Mode = 'ok' | 'no_input' | 'output_full' | 'slow' | 'paused';
const KIND = {
  smelter: ['Build_SmelterMk1_C', 'Smelter', 510, 1000, 4], constructor: ['Build_ConstructorMk1_C', 'Constructor', 800, 1000, 4], foundry: ['Build_FoundryMk1_C', 'Foundry', 1000, 900, 16],
  assembler: ['Build_AssemblerMk1_C', 'Assembler', 900, 1500, 15], refinery: ['Build_OilRefinery_C', 'Refinery', 1000, 2000, 30], manufacturer: ['Build_ManufacturerMk1_C', 'Manufacturer', 1800, 2000, 55],
} as const;
interface Machine { id: string; kind: keyof typeof KIND; out: Item; rate: number; in: [Item, number][]; circuit: number; mode: Mode; x: number; y: number }
interface Belt { pts: P[]; from: string; to: string; mk: number }

const machines: Machine[] = [];
const belts: Belt[] = [];
const joints: { x: number; y: number; merger: boolean }[] = [];
const cables: [P, P][] = [];
const pipes: P[][] = [];
let n = 0;
const lastPole: (P | null)[] = [];

/** A production line: a supply belt above, machines side by side, a collecting belt below. */
function row(x: number, y: number, kind: keyof typeof KIND, out: Item, rate: number, input: [Item, number][], count: number, circuit = 0, faults: Record<number, Mode> = {}, fluid = false) {
  const [cls, , w, h] = KIND[kind];
  const step = w + 400;
  const [top, bottom] = [y - h / 2 - 500, y + h / 2 + 500];
  const end = x + (count - 1) * step;
  if (fluid) pipes.push([[x - 1200, top], [end, top]]);
  else belts.push({ pts: [[x - 1600, top], [end, top]], from: 'line', to: 'line', mk: 3 });
  belts.push({ pts: [[x, bottom], [end + 1600, bottom]], from: 'line', to: 'line', mk: 2 });
  for (let i = 0; i < count; i++) {
    const mx = x + i * step;
    const id = `${cls}_${2146000000 + n++}`;
    machines.push({ id, kind, out, rate, in: input, circuit, mode: faults[i] ?? 'ok', x: mx, y });
    if (fluid) pipes.push([[mx, top], [mx, y - h / 2]]);
    else {
      belts.push({ pts: [[mx, top], [mx, y - h / 2]], from: 'line', to: id, mk: 2 });
      if (i < count - 1) joints.push({ x: mx, y: top, merger: false });
    }
    belts.push({ pts: [[mx, y + h / 2], [mx, bottom]], from: id, to: 'line', mk: 1 });
    if (i) {
      joints.push({ x: mx, y: bottom, merger: true });
      cables.push([[mx - step, y], [mx, y]]);
    }
  }
  const pole = lastPole[circuit];
  if (pole) cables.push([pole, [x, y]]);
  lastPole[circuit] = [x, y];
}
const feed = (...pts: P[]) => belts.push({ pts, from: 'line', to: 'line', mk: 3 });

// Iron
row(-134000, -76000, 'smelter', I.iron, 30, [[I.ironOre, 30]], 14);
row(-134000, -72600, 'constructor', I.plate, 20, [[I.iron, 30]], 10);
row(-134000, -69200, 'constructor', I.rod, 15, [[I.iron, 15]], 10);
row(-134000, -65800, 'constructor', I.screw, 40, [[I.rod, 10]], 10, 0, { 7: 'output_full', 8: 'output_full' });
row(-134000, -61800, 'assembler', I.rip, 5, [[I.plate, 30], [I.screw, 60]], 9);
row(-134000, -57400, 'assembler', I.rotor, 4, [[I.rod, 20], [I.screw, 100]], 5);
row(-125600, -57400, 'assembler', I.frame, 2, [[I.rip, 3], [I.rod, 12]], 3, 0, { 2: 'paused' });
for (const y of [-74900, -71500, -68100]) feed([-120000, y], [-119000, y], [-119000, y + 1300], [-135600, y + 1300]);
// Copper and electronics
row(-112500, -76000, 'smelter', I.copper, 30, [[I.copperOre, 30]], 12, 1, { 9: 'no_input', 10: 'no_input', 11: 'no_input' });
row(-112500, -72600, 'constructor', I.wire, 30, [[I.copper, 15]], 9, 1);
row(-112500, -69200, 'constructor', I.cable, 30, [[I.wire, 60]], 9, 1);
row(-112500, -65200, 'assembler', I.stator, 5, [[I.pipe, 15], [I.wire, 40]], 8, 1);
row(-112500, -60800, 'assembler', I.motor, 5, [[I.rotor, 10], [I.stator, 10]], 6, 1, { 5: 'slow' });
// Steel
row(-134000, -50000, 'foundry', I.steel, 45, [[I.ironOre, 45], [I.coal, 45]], 9);
row(-134000, -46600, 'constructor', I.beam, 15, [[I.steel, 60]], 10);
row(-134000, -43200, 'constructor', I.pipe, 20, [[I.steel, 30]], 10);
row(-134000, -39800, 'constructor', I.concrete, 15, [[I.stone, 45]], 10);
row(-134000, -35800, 'assembler', I.encased, 6, [[I.beam, 18], [I.concrete, 36]], 8);
// Oil
row(-86000, -56000, 'refinery', I.plastic, 20, [[I.oil, 30]], 8, 2, {}, true);
row(-86000, -51000, 'refinery', I.rubber, 20, [[I.oil, 30]], 8, 2, { 7: 'slow' }, true);
row(-86000, -46000, 'refinery', I.fuel, 40, [[I.oil, 60]], 6, 2, {}, true);
for (const y of [-57500, -52500, -47500]) pipes.push([[-87200, y], [-89000, y]]);
pipes.push([[-89000, -57500], [-89000, -40000], [-84000, -38000]]);

const generators = [
  ...Array.from({ length: 16 }, (_, i) => ({ id: `Build_GeneratorCoal_C_${2147100 + i}`, name: 'Coal Generator', cls: 'Build_GeneratorCoal_C', circuit: 0, mw: 75, x: -106000 + (i % 8) * 1500, y: -92000 + Math.floor(i / 8) * 3600, fuel: I.coal, amount: i === 15 ? 0 : 88 - i, w: 1000, h: 2600 })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: `Build_GeneratorFuel_C_${2147200 + i}`, name: 'Fuel-Powered Generator', cls: 'Build_GeneratorFuel_C', circuit: 2, mw: 250, x: -70500 + (i % 3) * 2600, y: -55000 + Math.floor(i / 3) * 3200, fuel: I.fuel, amount: 92 - i * 3, w: 2000, h: 2000 })),
];
generators.forEach((g, i) => { const next = generators[i + 1]; if (next && next.circuit === g.circuit) cables.push([[g.x, g.y], [next.x, next.y]]); });
cables.push([[-106000, -92000], [-134000, -76000]], [[-70500, -55000], [-75000, -56000]]);

const extractors = [
  ...([[-138500, -80500, 0], [-135500, -82500, 0], [-131800, -82000, 0], [-111500, -81000, 1], [-108600, -82200, 1], [-139500, -49500, 0], [-140500, -40500, 2], [-99000, -98500, 3], [-95000, -99500, 3]] as const).map(([x, y, r], i) => ({ id: `Build_MinerMk2_C_${2148000001 + i}`, name: 'Miner Mk.2', x, y, r, w: 600, h: 1400 })),
  ...([[-84000, -38000, 4], [-80500, -37000, 4], [-77000, -38200, 4]] as const).map(([x, y, r], i) => ({ id: `Build_OilPump_C_${2148000101 + i}`, name: 'Oil Extractor', x, y, r, w: 1000, h: 1500 })),
];
const ORES = [I.ironOre, I.copperOre, I.stone, I.coal, I.oil];
feed([-138500, -80000], [-138500, -77000], [-135600, -77000]);
feed([-135500, -82000], [-135500, -79000], [-138500, -79000]);
feed([-111500, -80500], [-114100, -78500], [-114100, -77000]);
feed([-139500, -49000], [-137500, -50950], [-135600, -50950]);
feed([-140500, -40000], [-138000, -40800], [-135600, -40800]);
feed([-99000, -98000], [-99000, -94500], [-106000, -94500]);
pipes.push([[-80500, -37000], [-84000, -38000]], [[-77000, -38200], [-80500, -37000]]);

const STATIONS: Record<string, P> = { 'Main factory': [-118000, -33000], 'Quartz mine': [-190000, 20000], 'Oil field': [-72000, -34000] };
const LINES: { id: string; name: string; stops: [string, string]; rail: P[] }[] = [
  { id: 'BP_Train_C_1', name: 'Quartz express', stops: ['Quartz mine', 'Main factory'], rail: [[-190000, 20000], [-178000, 12000], [-165000, -4000], [-150000, -20000], [-138000, -29000], [-126000, -32500], [-118000, -33000]] },
  { id: 'BP_Train_C_2', name: 'Plastic shuttle', stops: ['Main factory', 'Oil field'], rail: [[-118000, -33000], [-108000, -32500], [-98000, -29500], [-88000, -29500], [-79000, -32500], [-72000, -34000]] },
];
/** Rounds the corners of a line (Chaikin), as rails do. */
const smooth = (p: P[]): P[] => {
  let q = p;
  for (let k = 0; k < 3; k++) q = [q[0]!, ...q.slice(0, -1).flatMap(([x, y], i): P[] => { const [u, v] = q[i + 1]!; return [[x * 0.75 + u * 0.25, y * 0.75 + v * 0.25], [x * 0.25 + u * 0.75, y * 0.25 + v * 0.75]]; }), q[q.length - 1]!];
  return q;
};
const at = (p: P[], f: number): P => {
  const len = p.slice(1).map(([x, y], i) => Math.hypot(x - p[i]![0], y - p[i]![1]));
  let d = f * len.reduce((a, b) => a + b, 0);
  for (const [i, l] of len.entries()) {
    if (d <= l) return [p[i]![0] + ((p[i + 1]![0] - p[i]![0]) * d) / l, p[i]![1] + ((p[i + 1]![1] - p[i]![1]) * d) / l];
    d -= l;
  }
  return p[p.length - 1]!;
};
const loc = (x: number, y: number, rotation = 90, z = 0) => ({ x, y, z, rotation });
const box = (x: number, y: number, w: number, h: number) => ({ min: { x: x - w / 2, y: y - h / 2, z: 0 }, max: { x: x + w / 2, y: y + h / 2, z: 850 } });
const pct = (m: Machine) => (m.mode === 'ok' ? 100 : m.mode === 'slow' ? 42 : 0);
const line = (id: string, name: string, cls: string, p: P[], extra = {}) => {
  const s = p.map(([x, y]) => ({ x, y, z: 100 }));
  return { ID: id, Name: name, ClassName: cls, location: loc(...p[0]!), SplineData: s, location0: s[0], location1: s[s.length - 1], ...extra };
};
const storage: [string, number, number, [Item, number][]][] = [
  ['Plates and rods', -116500, -73500, [[I.plate, 4200], [I.rod, 3100]]], ['Screws', -116500, -66500, [[I.screw, 23500]]], ['Reinforced plates', -116500, -61500, [[I.rip, 1480]]],
  ['Rotors and frames', -116500, -57000, [[I.rotor, 640], [I.frame, 212]]], ['Wire and cable', -96500, -70500, [[I.wire, 14200], [I.cable, 5300]]], ['Motors', -98500, -60500, [[I.motor, 388], [I.stator, 720]]],
  ['Steel', -116500, -45000, [[I.beam, 2900], [I.pipe, 3650]]], ['Concrete', -116500, -40500, [[I.concrete, 9800]]], ['Encased beams', -116500, -36500, [[I.encased, 540]]], ['Plastic and rubber', -71500, -46000, [[I.plastic, 3300], [I.rubber, 2750]]],
];
const STACK: Record<string, number> = { Wire: 500, Screws: 500, Concrete: 500, Rotor: 100, Motor: 50, Stator: 100, 'Modular Frame': 50, 'Reinforced Iron Plate': 100, 'Encased Industrial Beam': 100 };
const stack = (i: Item) => STACK[i.Name] ?? 200;
const total = () => {
  const m = new Map<string, { it: Item; prod: number; max: number; used: number; need: number }>();
  const of = (i: Item) => m.get(i.ClassName) ?? m.set(i.ClassName, { it: i, prod: 0, max: 0, used: 0, need: 0 }).get(i.ClassName)!;
  for (const x of machines) {
    const o = of(x.out);
    o.prod += (x.rate * pct(x)) / 100;
    o.max += x.rate;
    for (const [i, q] of x.in) { const c = of(i); c.used += (q * pct(x)) / 100; c.need += q; }
  }
  for (const e of extractors) { const o = of(ORES[e.r]!); o.prod += 120; o.max += 120; }
  return [...m.values()];
};

export function demoHandle(endpoint: string, t: number): unknown[] | null {
  const a = (Date.now() / 60_000) * 2 * Math.PI;
  switch (endpoint) {
    case 'getPower': {
      const c = (id: number, used: number, cap: number, bat = 0, batCap = 0) => ({ CircuitGroupID: id, PowerProduction: used, PowerConsumed: used, PowerCapacity: cap, PowerMaxConsumed: used * 1.05, BatteryInput: batCap ? 12 : 0, BatteryOutput: 0, BatteryDifferential: batCap ? 12 : 0, BatteryPercent: bat, BatteryCapacity: batCap, BatteryTimeEmpty: '00:00:00', BatteryTimeFull: batCap ? '01:12:00' : '00:00:00', AssociatedCircuits: [id], FuseTriggered: false });
      return [c(0, 948, 1200, 86, 400), c(1, 312, 420), c(2, 655, 1500, 100, 200)];
    }
    case 'getGenerators':
      return generators.map((g) => ({ ID: g.id, Name: g.name, ClassName: g.cls, CircuitID: g.circuit, CircuitGroupID: g.circuit, BaseProd: g.mw, RegulatedDemandProd: g.amount ? g.mw * 0.8 : 0, IsFullBlast: false, CanStart: g.amount > 0, IsPaused: false, ProductionCapacity: g.mw, PowerProductionPotential: g.mw, FuelAmount: g.amount, FuelResource: g.fuel, NuclearWarning: 'None', location: loc(g.x, g.y), BoundingBox: box(g.x, g.y, g.w, g.h) }));
    case 'getFactory':
      return machines.map((m) => {
        const [cls, name, w, h, mw] = KIND[m.kind];
        const p = pct(m);
        return {
          ID: m.id, Name: name, ClassName: cls, location: loc(m.x, m.y), BoundingBox: box(m.x, m.y, w, h), Recipe: m.out.Name, RecipeClassName: `Recipe_${m.out.ClassName}`,
          production: [{ ...m.out, Amount: m.rate, CurrentProd: (m.rate * p) / 100, MaxProd: m.rate, ProdPercent: p }],
          ingredients: m.in.map(([i, q]) => ({ ...i, Amount: q, CurrentConsumed: (q * p) / 100, MaxConsumed: q, ConsPercent: p })),
          InputInventory: m.in.map(([i, q]) => ({ ...i, Amount: m.mode === 'no_input' ? 0 : m.mode === 'slow' ? q : q * 4, MaxAmount: q * 4 })),
          OutputInventory: [{ ...m.out, Amount: m.mode === 'output_full' ? 100 : 12, MaxAmount: 100 }],
          ManuSpeed: 100, Somersloops: 0, PowerShards: 0, IsConfigured: true, IsProducing: p > 0, IsPaused: m.mode === 'paused',
          PowerInfo: { CircuitGroupID: m.circuit, CircuitID: m.circuit, FuseTriggered: false, PowerConsumed: p ? mw : 0.1, MaxPowerConsumed: mw },
        };
      });
    case 'getProdStats':
      return total().map((s) => ({ ...s.it, ProdPerMin: '', ProdPercent: s.max ? (s.prod / s.max) * 100 : 0, ConsPercent: s.need ? (s.used / s.need) * 100 : 0, CurrentProd: s.prod, MaxProd: s.max, CurrentConsumed: s.used, MaxConsumed: s.need, Type: 'Belt' }));
    case 'getExtractor':
      return extractors.map((e) => { const o = ORES[e.r]!; return { ID: e.id, Name: e.name, ClassName: e.id.replace(/_\d+$/, ''), location: loc(e.x, e.y), BoundingBox: box(e.x, e.y, e.w, e.h), Recipe: o.Name, RecipeClassName: o.ClassName, production: [{ ...o, Amount: 1, CurrentProd: 120, MaxProd: 120, ProdPercent: 100 }], ManuSpeed: 100, IsConfigured: true, IsProducing: true, IsPaused: false, PowerInfo: { CircuitGroupID: 0, CircuitID: 0, PowerConsumed: 12 } }; });
    case 'getBelts':
      return belts.map((b, i) => line(`Build_ConveyorBeltMk${b.mk}_C_${i}`, `Conveyor Belt Mk.${b.mk}`, `Build_ConveyorBeltMk${b.mk}_C`, b.pts, { Connected0: true, ConnectedTo0: b.from, Connected1: true, ConnectedTo1: b.to, ItemsPerMinute: [60, 120, 270][b.mk - 1] }));
    case 'getSplitterMerger':
      return joints.map((j, i) => { const k = j.merger ? 'Merger' : 'Splitter'; return { ID: `Build_ConveyorAttachment${k}_C_${i}`, Name: `Conveyor ${k}`, ClassName: `Build_ConveyorAttachment${k}_C`, location: loc(j.x, j.y), BoundingBox: box(j.x, j.y, 400, 400) }; });
    case 'getCables':
      return cables.map(([[x0, y0], [x1, y1]], i) => ({ ID: `Build_PowerLine_C_${i}`, Name: 'Power Line', ClassName: 'Build_PowerLine_C', location0: { x: x0, y: y0, z: 300 }, location1: { x: x1, y: y1, z: 300 } }));
    case 'getPipes':
      return pipes.map((p, i) => line(`Build_Pipeline_C_${i}`, 'Pipeline', 'Build_Pipeline_C', p));
    case 'getTrainRails':
      return LINES.map((l, i) => line(`Build_RailroadTrack_C_${i}`, 'Railway', 'Build_RailroadTrack_C', smooth(l.rail)));
    case 'getTrains':
      return LINES.map((l, i) => {
        const phase = (t / 150 + 0.3 + i * 0.25) % 2;
        const [x, y] = at(smooth(l.rail), phase < 1 ? phase : 2 - phase);
        return { ID: l.id, Name: l.name, ClassName: 'BP_Train_C', location: { x, y, z: 0 }, ForwardSpeed: 112, ThrottlePercent: 100, TrainStation: l.stops[phase < 1 ? 1 : 0], Derailed: false, PendingDerail: false, Status: 'Self-Driving', TimeTable: l.stops.map((s) => ({ StationName: s })), TimeTableIndex: phase < 1 ? 1 : 0, SelfDriving: 'SDLE_NoError', Docking: 'TDS_None', Path: 'PDE_NoError', PayloadMass: 48000, MaxPayloadMass: 70000 };
      });
    case 'getTrainStation':
      return Object.entries(STATIONS).map(([Name, [x, y]], i) => ({ ID: `Build_TrainStation_C_${i}`, Name, ClassName: 'Build_TrainStation_C', location: loc(x, y, 0), BoundingBox: box(x, y, 1600, 3400), TransferRate: 2.4, InflowRate: 0, OutflowRate: 0, CargoInventory: [{}, {}] }));
    case 'getStorageInv':
      return storage.map(([Name, x, y, items], i) => ({ ID: `Build_StorageContainerMk2_C_${i + 1}`, Name, ClassName: 'Build_StorageContainerMk2_C', location: loc(x, y), BoundingBox: box(x, y, 500, 1100), Inventory: items.map(([k, q]) => ({ ...k, Amount: q, MaxAmount: stack(k) })), Slots: 48, SlotsUsed: Math.min(48, items.reduce((s, [k, q]) => s + Math.ceil(q / stack(k)), 0)) }));
    case 'getWorldInv':
      return storage.flatMap(([, , , items]) => items.map(([k, q]) => ({ ...k, Amount: q, MaxAmount: stack(k) })));
    case 'getPlayer':
      return [
        { ID: 'Char_Player_C_1', Name: 'Alex', ClassName: 'Char_Player_C', Online: true, PlayerHP: 100, Dead: false, location: { x: -115200 + Math.cos(a) * 250, y: -63500 + Math.sin(a) * 900, z: 400, rotation: (((a * 180) / Math.PI + 180) % 360) } },
        { ID: 'Char_Player_C_2', Name: 'Robin', ClassName: 'Char_Player_C', Online: true, PlayerHP: 84, Dead: false, location: { x: -92500, y: -62000, z: 120, rotation: 40 } },
        { ID: 'Char_Player_C_3', Name: 'Sam', ClassName: 'Char_Player_C', Online: false, PlayerHP: 100, Dead: false, location: { x: 0, y: 0, z: 0, rotation: 0 } },
      ];
    case 'getDroneStation':
    case 'getDrone':
    case 'getTruckStation':
    case 'getVehicles':
      return [];
    default:
      return null;
  }
}
