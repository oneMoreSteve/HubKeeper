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
  no_power: { priority: 'high', label: (n) => `${n} machine${n > 1 ? 's' : ''} sans courant`, hint: 'Vérifiez le câblage, l’interrupteur ou le réseau.' },
  no_input: { priority: 'medium', label: (n) => `${n} machine${n > 1 ? 's' : ''} sans ingrédient`, hint: 'Approvisionnement en amont à vérifier' },
  output_full: { priority: 'medium', label: (n) => `${n} machine${n > 1 ? 's' : ''} bloquée${n > 1 ? 's' : ''}, sortie pleine`, hint: 'Rien n’évacue la production' },
  unconfigured: { priority: 'low', label: (n) => `${n} machine${n > 1 ? 's' : ''} sans recette`, hint: 'Choisissez une recette ou démontez-la.' },
  slow: { priority: 'low', label: (n) => `${n} machine${n > 1 ? 's' : ''} sous-alimentée${n > 1 ? 's' : ''}`, hint: 'Un ingrédient arrive trop lentement' },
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

const DIRS = ['à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest', 'au nord', 'au nord-est'];

/** Position relative au HUB (dans le jeu, X vers l'est et Y vers le sud). */
export function describeWhere(loc: { x: number; y: number } | null, hub: { x: number; y: number } | null): string | null {
  if (!loc || !hub) return null;
  const dx = loc.x - hub.x;
  const dy = loc.y - hub.y;
  const m = Math.round(Math.hypot(dx, dy) / 100);
  if (m < 30) return 'près du HUB';
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI; // 0 = est, 90 = sud
  const dir = DIRS[Math.round(((angle + 360) % 360) / 45) % 8];
  return `à ${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`} ${dir} du HUB`;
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
        title: `Fusible grillé — réseau ${c.groupId}`,
        short: `Fusible réseau ${c.groupId}`,
        facts: [`${Math.round(c.maxConsumed)} MW demandés`, `${Math.round(c.capacity)} MW dispo`],
        hint: 'Coupez une ligne non essentielle, puis réarmez le fusible sur un générateur ou un poste électrique.',
        detail: `Demande ${Math.round(c.maxConsumed)} MW pour ${Math.round(c.capacity)} MW disponibles. Réduisez la charge puis réarmez le fusible sur un générateur ou un poste électrique.`,
        location: where,
        count: 1,
        spots: gens.flatMap((g) => spot(g.name, g.location)),
      });
    } else if (c.capacity > 0 && c.maxConsumed > c.capacity) {
      push({
        id: `overload:${c.groupId}`,
        priority: 'high',
        category: 'power',
        title: `Réseau ${c.groupId} en surcharge`,
        short: `Surcharge réseau ${c.groupId}`,
        facts: [`${Math.round(c.maxConsumed)} MW au pic`, `${Math.round(c.capacity)} MW dispo`],
        hint: 'Ajoutez de la production ou coupez une ligne avant que le fusible saute.',
        detail: `${Math.round(c.maxConsumed)} MW demandés au pic pour ${Math.round(c.capacity)} MW : le fusible risque de sauter. Ajoutez de la production ou coupez une ligne.`,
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
        title: `Fusible dans ${left} — réseau ${c.groupId}`,
        short: `Fusible dans ${left}`,
        facts: [`Réseau ${c.groupId}`, `déficit ${Math.round(f.deficit)} MW`, `batteries ${Math.round(c.battery.percent)} %`],
        hint: 'Ajoutez de la production ou coupez une ligne non essentielle avant que les batteries soient vides.',
        detail: `Les batteries compensent ${Math.round(f.deficit)} MW et seront vides dans ${left} : le fusible sautera. Ajoutez de la production ou coupez une ligne non essentielle.`,
        location: where,
        count: 1,
        spots: gens.flatMap((g) => spot(g.name, g.location)),
      });
    } else if (c.battery && c.battery.differential < 0 && c.battery.percent < 25) {
      push({
        id: `battery:${c.groupId}`,
        priority: 'high',
        category: 'power',
        title: `Batteries presque vides — réseau ${c.groupId}`,
        short: `Batteries ${Math.round(c.battery.percent)} %`,
        facts: [`Réseau ${c.groupId}`, ...(c.battery.timeEmpty ? [`vides dans ${c.battery.timeEmpty}`] : [])],
        hint: 'Ajoutez de la production ou réduisez la consommation.',
        detail: `${Math.round(c.battery.percent)} % et en décharge${c.battery.timeEmpty ? `, vides dans ${c.battery.timeEmpty}` : ''}.`,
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
      title: `${n} générateur${n > 1 ? 's' : ''} sans carburant`,
      short: n > 1 ? `${n} générateurs à sec` : 'Générateur à sec',
      facts: [...uniq(group.map((g) => g.name)).slice(0, 2), `Réseau ${listNames(uniq(group.map((g) => String(g.circuitId))))}`],
      hint: 'Rechargez-les ou automatisez leur approvisionnement.',
      detail: `${listNames(uniq(group.map((g) => g.name)))} — réseau ${listNames(uniq(group.map((g) => String(g.circuitId))))}. Rechargez-les ou automatisez l’approvisionnement.`,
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
        problem === 'no_input' && missing[0] ? `${first ? `${first} : ` : ''}manque ${missing[0]}`
        : problem === 'output_full' ? `Sortie pleine : ${full[0] ?? first}`
        : problem === 'no_power' ? `${n} sans courant`
        : problem === 'unconfigured' ? `${n} sans recette`
        : `${n} sous-alimentée${n > 1 ? 's' : ''}`;
      if (problem === 'no_input') {
        if (missing.length) detail = `Manque : ${listNames(missing)}. ${rule.hint}.`;
        else detail = `${rule.hint}.`;
      } else if (problem === 'output_full') {
        detail = `${full.length ? `${listNames(full)} s’accumule. ` : ''}${rule.hint} : convoyeur saturé, stockage plein ou consommateur arrêté.`;
      }
      push({
        id: `machines:${problem}:${group.map((m) => m.id).sort().join(',').slice(0, 120)}`,
        priority: rule.priority,
        category: 'machines',
        title: `${rule.label(n)}${recipes.length ? ` — ${listNames(recipes, 2)}` : ''}`,
        detail,
        short,
        facts: [`${n} machine${n > 1 ? 's' : ''}`, ...recipes.slice(0, 2), ...(problem === 'no_input' ? missing.slice(0, 2).map((x) => `${x} : 0`) : [])],
        hint: problem === 'no_input' ? 'Vérifiez la foreuse ou le convoyeur qui alimente ces machines.' : problem === 'output_full' ? 'Videz la sortie ou ajoutez un conteneur ou un consommateur en aval.' : rule.hint,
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
      title: `Stockage plein : ${c.name}${top ? ` — ${top}` : ''}`,
      short: 'Stockage plein',
      facts: [c.name, ...(top ? [top] : [])],
      hint: 'Videz-le, ajoutez un conteneur ou envoyez le surplus au Puits A.W.E.S.O.M.E.',
      detail: `Rempli à ${Math.round(c.fill)} % : ce qui l’alimente va se bloquer. Videz-le, ajoutez un conteneur ou envoyez le surplus au Puits A.W.E.S.O.M.E.`,
      location: c.location,
      count: 1,
      spots: spot(c.name, c.location),
    });
  }

  // Logistique
  for (const [i, l] of (input.logistics ?? []).entries()) {
    const kind = l.kind === 'train' ? 'Train' : l.kind === 'drone' ? 'Port de drones' : 'Véhicule';
    push({
      id: `logistics:${l.kind}:${l.name}:${i}`,
      priority: l.level === 'critical' ? 'critical' : 'high',
      category: 'logistics',
      title: `${kind} « ${l.name} » : ${l.message}`,
      short: `${kind} : ${l.message}`,
      facts: [l.name],
      hint: l.kind === 'train' ? 'Vérifiez les rails, les signaux et l’horaire.' : 'Vérifiez le trajet, le carburant et la destination.',
      detail: l.kind === 'train' ? 'Vérifiez les rails, les signaux et l’horaire.' : 'Vérifiez le trajet, le carburant et la destination.',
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
      ? `${src.name} en a ${Math.round(src.surplus)}/min en trop : reliez-la (tapis, train, camion ou drone).`
      : b.globalNet < 0
        ? `Il en manque ${Math.round(-b.globalNet)}/min dans toute la partie : ajoutez de la production.`
        : 'Aucune usine n’en a en trop : ajoutez de la production ou une liaison.';
    push({
      id: `bottleneck:${b.zone.id}:${b.item.key}`,
      priority: 'medium',
      category: 'logistics',
      title: `${b.zone.name} : il manque ${n} ${b.item.name.toLowerCase()}/min`,
      short: `Manque ${b.item.name.toLowerCase()}`,
      facts: [b.zone.name, `${n}/min à importer`, `${b.item.machines} machine${b.item.machines > 1 ? 's' : ''} à l’arrêt`],
      hint,
      detail: `${b.zone.name} consomme plus de ${b.item.name.toLowerCase()} qu’elle n’en produit (${n}/min à plein régime) et ${b.item.machines} machine${b.item.machines > 1 ? 's sont' : ' est'} à l’arrêt faute d’en recevoir. ${hint}`,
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
      title: `Module de largage ouvrable${p.need ? ` (${p.need} en stock)` : ''}`,
      short: 'Module à ouvrir',
      facts: p.need ? [p.need] : ['sans coût'],
      hint: p.need ? `Prenez ${p.need} dans vos stocks avant de partir.` : 'Il s’ouvre directement.',
      detail: p.need ? `Il faut ${p.need} pour l’ouvrir, et vous les avez en stock.` : 'Rien à fournir : il s’ouvre directement.',
      location: loc,
      count: 1,
      spots: spot('Module de largage', loc),
    });
  }

  return items.sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.count - a.count || a.title.localeCompare(b.title));
}
