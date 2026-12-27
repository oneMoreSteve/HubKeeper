import type { CircuitView, GeneratorView, MachineProblem, MachineView } from './types.js';
import type { LogisticsIssue } from './logistics.js';
import { forecastCircuit, formatMinutes } from './power.js';
import type { Bottleneck } from './factories.js';

/**
 * « À faire » : ce qui demande une intervention en jeu, priorisé et localisé.
 * Les machines à l'arrêt sont regroupées par motif et par zone (proximité) pour qu'un
 * seul déplacement règle le groupe ; chaque élément porte une position « intervenir ici ».
 */

export type TodoPriority = 'critical' | 'high' | 'medium' | 'low';
export type TodoCategory = 'power' | 'fuel' | 'machines' | 'storage' | 'logistics' | 'explore';
export interface Spot {
  name: string;
  x: number;
  y: number;
}
export interface TodoItem {
  id: string;
  priority: TodoPriority;
  category: TodoCategory;
  title: string;
  detail: string;
  /** Titre de 2 à 4 mots pour un coup d'œil en jeu. */
  short: string;
  /** Faits clés affichés en pastilles (« 75 MW demandés »…). */
  facts: string[];
  /** Que faire, en une phrase. */
  hint: string;
  /** Distance au HUB en mètres et direction (0 = nord, sens horaire), si connues. */
  distanceM: number | null;
  bearing: number | null;
  /** Repère principal (centre du groupe). */
  location: { x: number; y: number } | null;
  /** « à 120 m au nord-est du HUB » quand la position du HUB est connue. */
  where: string | null;
  count: number;
  spots: Spot[];
}

export interface TodoContainer {
  id: string;
  name: string;
  fill: number;
  items: { name: string; amount: number }[];
  location: { x: number; y: number } | null;
}

/** Rayon de regroupement : 80 m (unités du jeu en centimètres). */
const ZONE_RADIUS = 8_000;
const RANK: Record<TodoPriority, number> = { critical: 0, high: 1, medium: 2, low: 3 };

const MACHINE_RULES: Partial<Record<MachineProblem, { priority: TodoPriority; label: (n: number) => string; hint: string }>> = {
  no_power: { priority: 'high', label: (n) => `${n} machine${n === 1 ? '' : 's'} without power`, hint: 'Check the wiring, the switch or the grid.' },
  no_input: { priority: 'medium', label: (n) => `${n} machine${n === 1 ? '' : 's'} without ingredients`, hint: 'Upstream supply to check' },
  output_full: { priority: 'medium', label: (n) => `${n} machine${n === 1 ? '' : 's'} blocked, output full`, hint: 'Nothing clears the output' },
  unconfigured: { priority: 'low', label: (n) => `${n} machine${n === 1 ? '' : 's'} without a recipe`, hint: 'Choose a recipe or dismantle it.' },
  slow: { priority: 'low', label: (n) => `${n} machine${n === 1 ? '' : 's'} underfed`, hint: 'An ingredient arrives too slowly' },
};

function cluster<T extends { location: { x: number; y: number } | null }>(list: T[]): T[][] {
  const groups: { cx: number; cy: number; members: T[] }[] = [];
  const nowhere: T[] = [];
  for (const m of list) {
    if (!m.location) {
      nowhere.push(m);
      continue;
    }
    const g = groups.find((g) => Math.hypot(g.cx - m.location!.x, g.cy - m.location!.y) <= ZONE_RADIUS);
    if (g) {
      g.members.push(m);
      g.cx = g.members.reduce((s, x) => s + x.location!.x, 0) / g.members.length;
      g.cy = g.members.reduce((s, x) => s + x.location!.y, 0) / g.members.length;
    } else groups.push({ cx: m.location.x, cy: m.location.y, members: [m] });
  }
  return [...groups.map((g) => g.members), ...(nowhere.length ? [nowhere] : [])];
}

function centroid(points: { location: { x: number; y: number } | null }[]): { x: number; y: number } | null {
  const ok = points.filter((p) => p.location);
  if (!ok.length) return null;
  return { x: ok.reduce((s, p) => s + p.location!.x, 0) / ok.length, y: ok.reduce((s, p) => s + p.location!.y, 0) / ok.length };
}

/** Distance (m) et cap (degrés, 0 = nord, sens horaire) depuis le HUB ; X vers l'est, Y vers le sud. */
export function relativeToHub(loc: { x: number; y: number } | null, hub: { x: number; y: number } | null): { distanceM: number; bearing: number } | null {
  if (!loc || !hub) return null;
  const dx = loc.x - hub.x;
  const dy = loc.y - hub.y;
  return { distanceM: Math.round(Math.hypot(dx, dy) / 100), bearing: Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360) };
}

const DIRS = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];

/** Position relative au HUB (dans le jeu, X vers l'est et Y vers le sud). */
export function describeWhere(loc: { x: number; y: number } | null, hub: { x: number; y: number } | null): string | null {
  if (!loc || !hub) return null;
  const dx = loc.x - hub.x;
  const dy = loc.y - hub.y;
  const m = Math.round(Math.hypot(dx, dy) / 100);
  if (m < 30) return 'near the HUB';
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI; // 0 = est, 90 = sud
  const dir = DIRS[Math.round(((angle + 360) % 360) / 45) % 8];
  return `${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`} ${dir} of the HUB`;
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
const listNames = (xs: string[], max = 3) => (xs.length > max ? `${xs.slice(0, max).join(', ')}…` : xs.join(', '));

export function buildTodo(input: {
  circuits: CircuitView[];
  generators: GeneratorView[];
  machines: MachineView[] | null;
  containers?: TodoContainer[];
  logistics?: LogisticsIssue[];
  hub?: { x: number; y: number } | null;
  /** Modules de largage non ouverts dont l'objet requis est en stock (ou sans coût). */
  pods?: { id: string; x: number; y: number; need: string | null }[];
  /** Manques entre usines (voir factories.ts). */
  bottlenecks?: Bottleneck[];
}): TodoItem[] {
  const hub = input.hub ?? null;
  const items: TodoItem[] = [];
  const push = (it: Omit<TodoItem, 'where' | 'distanceM' | 'bearing'>) => {
    const rel = relativeToHub(it.location, hub);
    items.push({ ...it, where: describeWhere(it.location, hub), distanceM: rel?.distanceM ?? null, bearing: rel?.bearing ?? null });
  };
  const spot = (name: string, l: { x: number; y: number } | null): Spot[] => (l ? [{ name, x: l.x, y: l.y }] : []);

  // Énergie
  for (const c of input.circuits) {
    const onCircuit = (id: number) => id === c.groupId || c.circuits.includes(id);
    const gens = input.generators.filter((g) => onCircuit(g.circuitId));
    // Sans générateur relevé sur ce réseau, on vise les machines qu'il alimente.
    const where = centroid(gens) ?? centroid((input.machines ?? []).filter((m) => onCircuit(m.circuitGroupId)));
    if (c.fuseTriggered) {
      push({
        id: `fuse:${c.groupId}`,
        priority: 'critical',
        category: 'power',
        title: `Fuse blown — grid ${c.groupId}`,
        short: `Fuse on grid ${c.groupId}`,
        facts: [`${Math.round(c.maxConsumed)} MW needed`, `${Math.round(c.capacity)} MW available`],
        hint: 'Cut a non-essential line, then reset the fuse on a generator or a power switch.',
        detail: `Needs ${Math.round(c.maxConsumed)} MW for ${Math.round(c.capacity)} MW available. Reduce the load, then reset the fuse on a generator or a power switch.`,
        location: where,
        count: 1,
        spots: gens.flatMap((g) => spot(g.name, g.location)),
      });
    } else if (c.capacity > 0 && c.maxConsumed > c.capacity) {
      push({
        id: `overload:${c.groupId}`,
        priority: 'high',
        category: 'power',
        title: `Grid ${c.groupId} overloaded`,
        short: `Overload on grid ${c.groupId}`,
        facts: [`${Math.round(c.maxConsumed)} MW at peak`, `${Math.round(c.capacity)} MW available`],
        hint: 'Add production or cut a line before the fuse blows.',
        detail: `${Math.round(c.maxConsumed)} MW needed at peak for ${Math.round(c.capacity)} MW: the fuse may blow. Add production or cut a line.`,
        location: where,
        count: 1,
        spots: [],
      });
    }
    const f = c.forecast ?? forecastCircuit(c);
    if (f.level !== 'ok' && f.minutesLeft !== null && c.battery) {
      // Le réseau vit sur ses batteries : le fusible sautera quand elles seront vides.
      const left = formatMinutes(f.minutesLeft);
      push({
        id: `fuse-soon:${c.groupId}`,
        priority: f.level === 'critical' ? 'critical' : 'high',
        category: 'power',
        title: `Fuse blows in ${left} — grid ${c.groupId}`,
        short: `Fuse blows in ${left}`,
        facts: [`Grid ${c.groupId}`, `${Math.round(f.deficit)} MW deficit`, `batteries ${Math.round(c.battery.percent)} %`],
        hint: 'Add production or cut a non-essential line before the batteries run out.',
        detail: `The batteries make up for ${Math.round(f.deficit)} MW and will be empty in ${left}: the fuse will blow. Add production or cut a non-essential line.`,
        location: where,
        count: 1,
        spots: gens.flatMap((g) => spot(g.name, g.location)),
      });
    } else if (c.battery && c.battery.differential < 0 && c.battery.percent < 25) {
      push({
        id: `battery:${c.groupId}`,
        priority: 'high',
        category: 'power',
        title: `Batteries almost empty — grid ${c.groupId}`,
        short: `Batteries ${Math.round(c.battery.percent)} %`,
        facts: [`Grid ${c.groupId}`, ...(c.battery.timeEmpty ? [`empty in ${c.battery.timeEmpty}`] : [])],
        hint: 'Add production or reduce consumption.',
        detail: `${Math.round(c.battery.percent)} % and discharging${c.battery.timeEmpty ? `, empty in ${c.battery.timeEmpty}` : ''}.`,
        location: where,
        count: 1,
        spots: [],
      });
    }
  }

  // Carburant
  const dry = input.generators.filter((g) => g.type !== 'geothermal' && g.fuelAmount <= 0 && !g.isPaused);
  for (const group of cluster(dry)) {
    const n = group.length;
    push({
      id: `fuel:${group.map((g) => g.id).sort().join(',').slice(0, 120)}`,
      priority: 'high',
      category: 'fuel',
      title: `${n} generator${n === 1 ? '' : 's'} without fuel`,
      short: n > 1 ? `${n} empty generators` : 'Empty generator',
      facts: [...uniq(group.map((g) => g.name)).slice(0, 2), `Grid ${listNames(uniq(group.map((g) => String(g.circuitId))))}`],
      hint: 'Refuel them or automate their supply.',
      detail: `${listNames(uniq(group.map((g) => g.name)))} — grid ${listNames(uniq(group.map((g) => String(g.circuitId))))}. Refuel them or automate the supply.`,
      location: centroid(group),
      count: n,
      spots: group.flatMap((g) => spot(g.name, g.location)),
    });
  }

  // Machines à l'arrêt, groupées par motif puis par zone
  for (const [problem, rule] of Object.entries(MACHINE_RULES) as [MachineProblem, NonNullable<(typeof MACHINE_RULES)[MachineProblem]>][]) {
    // Sans courant à cause d'un fusible grillé : déjà couvert par l'élément « fusible ».
    const blown = new Set(input.circuits.filter((c) => c.fuseTriggered).flatMap((c) => [c.groupId, ...c.circuits]));
    const list = (input.machines ?? []).filter((m) => m.problems.includes(problem) && !m.isPaused && !(problem === 'no_power' && blown.has(m.circuitGroupId)));
    for (const group of cluster(list)) {
      const n = group.length;
      const recipes = uniq(group.map((m) => m.recipe || m.product));
      let detail = rule.hint;
      const missing = uniq(group.flatMap((m) => m.inputs.filter((i) => i.amount < Math.max(1, i.need ?? 1)).map((i) => i.name)));
      const full = uniq(group.flatMap((m) => m.outputs.filter((o) => o.max > 0 && o.amount >= o.max * 0.95).map((o) => o.name)));
      const first = recipes[0] ?? '';
      const short =
        problem === 'no_input' && missing[0] ? first ? `${first}: short of ${missing[0]}` : `Short of ${missing[0]}`
        : problem === 'output_full' ? `Output full: ${full[0] ?? first}`
        : problem === 'no_power' ? `${n} without power`
        : problem === 'unconfigured' ? `${n} without a recipe`
        : `${n} underfed`;
      if (problem === 'no_input') {
        if (missing.length) detail = `Missing: ${listNames(missing)}. ${rule.hint}.`;
        else detail = `${rule.hint}.`;
      } else if (problem === 'output_full') {
        detail = `${full.length ? `${listNames(full)} is piling up. ` : ''}${rule.hint}: conveyor saturated, storage full or consumer stopped.`;
      }
      push({
        id: `machines:${problem}:${group.map((m) => m.id).sort().join(',').slice(0, 120)}`,
        priority: rule.priority,
        category: 'machines',
        title: `${rule.label(n)}${recipes.length ? ` — ${listNames(recipes, 2)}` : ''}`,
        detail,
        short,
        facts: [`${n} machine${n > 1 ? 's' : ''}`, ...recipes.slice(0, 2), ...(problem === 'no_input' ? missing.slice(0, 2).map((x) => `${x}: 0`) : [])],
        hint: problem === 'no_input' ? 'Check the miner or conveyor feeding these machines.' : problem === 'output_full' ? 'Empty the output or add a container or a consumer downstream.' : rule.hint,
        location: centroid(group),
        count: n,
        spots: group.flatMap((m) => spot(m.name, m.location)),
      });
    }
  }

  // Stockage plein
  for (const c of input.containers ?? []) {
    if (c.fill < 95) continue;
    const top = c.items[0]?.name;
    push({
      id: `storage:${c.id}`,
      priority: 'medium',
      category: 'storage',
      title: `Storage full: ${c.name}${top ? ` — ${top}` : ''}`,
      short: 'Storage full',
      facts: [c.name, ...(top ? [top] : [])],
      hint: 'Empty it, add a container or send the surplus to the AWESOME Sink.',
      detail: `${Math.round(c.fill)} % full: whatever feeds it will get blocked. Empty it, add a container or send the surplus to the AWESOME Sink.`,
      location: c.location,
      count: 1,
      spots: spot(c.name, c.location),
    });
  }

  // Logistique
  for (const [i, l] of (input.logistics ?? []).entries()) {
    const kind = l.kind === 'train' ? 'Train' : l.kind === 'drone' ? 'Drone port' : 'Vehicle';
    push({
      id: `logistics:${l.kind}:${l.name}:${i}`,
      priority: l.level === 'critical' ? 'critical' : 'high',
      category: 'logistics',
      title: `${kind} “${l.name}”: ${l.message}`,
      short: `${kind}: ${l.message}`,
      facts: [l.name],
      hint: l.kind === 'train' ? 'Check the rails, signals and timetable.' : 'Check the route, fuel and destination.',
      detail: l.kind === 'train' ? 'Check the rails, signals and timetable.' : 'Check the route, fuel and destination.',
      location: l.location ?? null,
      count: 1,
      spots: spot(l.name, l.location ?? null),
    });
  }

  // Logistique entre usines : une usine manque d'un ingrédient qu'elle ne produit pas assez elle-même.
  for (const b of input.bottlenecks ?? []) {
    if (b.need <= 0) continue; // l'usine en produit assez : c'est un problème d'alimentation local, déjà signalé avec les machines
    const n = Math.round(b.need);
    const src = b.sources[0];
    const hint = src
      ? `${src.name} has ${Math.round(src.surplus)}/min to spare: connect it (belt, train, truck or drone).`
      : b.globalNet < 0
        ? `${Math.round(-b.globalNet)}/min are missing across the whole game: add production.`
        : 'No factory has a surplus: add production or a connection.';
    push({
      id: `bottleneck:${b.zone.id}:${b.item.key}`,
      priority: 'medium',
      category: 'logistics',
      title: `${b.zone.name}: short of ${n} ${b.item.name.toLowerCase()}/min`,
      short: `Short of ${b.item.name.toLowerCase()}`,
      facts: [b.zone.name, `${n}/min to import`, `${b.item.machines} machine${b.item.machines === 1 ? '' : 's'} stopped`],
      hint,
      detail: `${b.zone.name} uses more ${b.item.name.toLowerCase()} than it produces (${n}/min at full speed) and ${b.item.machines} machine${b.item.machines === 1 ? ' is' : 's are'} stopped for lack of it. ${hint}`,
      location: { x: b.zone.x, y: b.zone.y },
      count: b.item.machines,
      spots: b.zone.spots,
    });
  }

  // Exploration : modules de largage qu'on peut ouvrir tout de suite.
  for (const p of input.pods ?? []) {
    const loc = { x: p.x, y: p.y };
    push({
      id: `pod:${p.id}`,
      priority: 'low',
      category: 'explore',
      title: `Drop pod can be opened${p.need ? ` (${p.need} in stock)` : ''}`,
      short: 'Pod to open',
      facts: p.need ? [p.need] : ['no cost'],
      hint: p.need ? `Take ${p.need} from your stocks before you leave.` : 'It opens directly.',
      detail: p.need ? `It takes ${p.need} to open it, and you have them in stock.` : 'Nothing to provide: it opens directly.',
      location: loc,
      count: 1,
      spots: spot('Drop pod', loc),
    });
  }

  return items.sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.count - a.count || a.title.localeCompare(b.title));
}
