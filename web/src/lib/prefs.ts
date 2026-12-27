import { TEXT_SIZES } from './textSize';
import { tx } from '../i18n';

/**
 * Préférences personnelles : elles ne changent que l'affichage de celui qui les règle, jamais la partie.
 * Enregistrées dans le compte ; un écran peut avoir ses propres valeurs par-dessus.
 */
export const DEFAULTS = {
  // Carte
  mapScale: 1,
  mapLabels: 'product',
  mapGroup: true,
  mapLegend: true,
  mapBg: true,
  mapNotes: true,
  mapTaken: false,
  /** Ce qui est masqué (et non affiché) : un nouveau calque apparaît donc de lui-même. */
  hideLayers: [] as string[],
  hidePurity: [] as string[],
  hideCollect: [] as string[],
  hidePlan: ['cables'] as string[],
  nodeRes: '',
  // Flèches et cadrage
  arrowPlayers: true,
  arrowHub: true,
  mapStart: 'last',
  player: '',
  /** Distance (km) au-delà de laquelle Auto ne cadre plus un joueur ; 0 = sans limite. */
  autoKm: 1,
  // Notifications
  bellFaults: ['no_power', 'no_fuel', 'no_input', 'derailed'] as string[],
  /** Minutes d'arrêt avant de signaler (le courant et les trains restent immédiats). */
  bellDelay: 1,
  hideJournal: [] as string[],
  blink: true,
  // Portail
  lang: 'auto',
  textSize: 'normal',
  navCollapsed: false,
  home: '/',
  relaunch: true,
};
export type Prefs = typeof DEFAULTS;
export type PrefKey = keyof Prefs;
export type PrefPatch = { [K in PrefKey]?: Prefs[K] | null };
type Opt<T> = { v: T; label: string };

export const SCALES: Opt<number>[] = [
  { v: 0.75, label: tx('Small') },
  { v: 1, label: tx('Normal') },
  { v: 1.35, label: tx('Large#2') },
  { v: 1.75, label: tx('Very large#2') },
];
export const LABELS: Opt<string>[] = [
  { v: 'off', label: tx('None#2') },
  { v: 'type', label: 'Type' },
  { v: 'product', label: tx('Product') },
  { v: 'both', label: tx('Both') },
];
export const LAYER_OPTS: Opt<string>[] = [
  { v: 'machines', label: 'Machines' },
  { v: 'power', label: tx('Generators') },
  { v: 'extract', label: 'Extraction' },
  { v: 'storage', label: tx('Storage') },
  { v: 'logistics', label: tx('Logistics') },
  { v: 'players', label: tx('Players and HUB') },
  { v: 'nodes', label: tx('Free resource nodes') },
];
export const PLAN_OPTS: Opt<string>[] = [
  { v: 'belts', label: tx('Conveyors') },
  { v: 'pipes', label: tx('Pipes and rails') },
  { v: 'cables', label: tx('Power grids') },
];
export const PURITY_OPTS: Opt<string>[] = [
  { v: 'Pure', label: tx('Pure') },
  { v: 'Normal', label: tx('Normal#2') },
  { v: 'Impure', label: tx('Impure') },
];
export const COLLECT_OPTS: Opt<string>[] = [
  { v: 'slugs', label: tx('Power slugs') },
  { v: 'somersloop', label: 'Somersloops' },
  { v: 'mercer', label: tx('Mercer Spheres') },
  { v: 'pod', label: tx('Drop pods') },
];
export const START_OPTS: Opt<string>[] = [
  { v: 'last', label: tx('Same as last time') },
  { v: 'player', label: tx('Follow my player') },
  { v: 'auto', label: tx('Auto (all players)') },
  { v: 'factory', label: tx('Whole factory') },
];
export const AUTO_KM_OPTS: Opt<number>[] = [
  { v: 0.5, label: '500 m' },
  { v: 1, label: '1 km' },
  { v: 2, label: '2 km' },
  { v: 5, label: '5 km' },
  { v: 0, label: tx('No limit') },
];
export const BELL_OPTS: Opt<string>[] = [
  { v: 'no_power', label: tx('No power') },
  { v: 'no_fuel', label: tx('No fuel') },
  { v: 'no_input', label: tx('No ingredients') },
  { v: 'derailed', label: tx('Derailed trains') },
  { v: 'slow', label: tx('Underfed') },
  { v: 'output_full', label: tx('Outputs full') },
];
export const DELAY_OPTS: Opt<number>[] = [
  { v: 1, label: '1 min' },
  { v: 3, label: '3 min' },
  { v: 5, label: '5 min' },
  { v: 10, label: '10 min' },
];
export const JOURNAL_OPTS: Opt<string>[] = [
  { v: 'alert', label: tx('Power and factory alerts') },
  { v: 'player', label: tx('Players') },
  { v: 'progress', label: tx('Progress') },
  { v: 'server', label: tx('Server and session') },
];
export const HOME_OPTS: Opt<string>[] = [
  { v: '/', label: tx('Dashboard') },
  { v: '/factory', label: tx('Companion') },
  { v: '/factory/map', label: tx('Map') },
  { v: '/factory/map?plein=1', label: tx('Full-screen map') },
];
export const LANG_OPTS: Opt<string>[] = [
  { v: 'auto', label: tx('Automatic') },
  { v: 'en', label: 'English' },
  { v: 'fr', label: 'Français' },
];
export const TEXT_OPTS: Opt<string>[] = TEXT_SIZES.map((s) => ({ v: s.key, label: s.label }));

const vals = (o: Opt<string | number>[]) => o.map((x) => x.v);
const ALLOWED: Partial<Record<PrefKey, (string | number)[]>> = {
  mapScale: vals(SCALES),
  mapLabels: vals(LABELS),
  hideLayers: vals(LAYER_OPTS),
  hidePlan: vals(PLAN_OPTS),
  hidePurity: vals(PURITY_OPTS),
  hideCollect: vals(COLLECT_OPTS),
  mapStart: vals(START_OPTS),
  autoKm: vals(AUTO_KM_OPTS),
  bellFaults: vals(BELL_OPTS),
  bellDelay: vals(DELAY_OPTS),
  hideJournal: vals(JOURNAL_OPTS),
  home: vals(HOME_OPTS),
  lang: vals(LANG_OPTS),
  textSize: vals(TEXT_OPTS),
};

function valid(k: PrefKey, v: unknown): boolean {
  const d = DEFAULTS[k];
  const ok = ALLOWED[k];
  if (Array.isArray(d)) return Array.isArray(v) && v.every((x) => ok!.includes(x as string));
  return typeof v === typeof d && (!ok || ok.includes(v as string));
}

/** Valeurs effectives : défauts, puis compte, puis écran. Une valeur inconnue ou abîmée est ignorée. */
export function resolvePrefs(...layers: (Record<string, unknown> | null | undefined)[]): Prefs {
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const l of layers)
    for (const k of Object.keys(DEFAULTS) as PrefKey[]) {
      if (!l || !Object.hasOwn(l, k)) continue;
      // L'adresse de la carte a changé depuis les premières versions.
      const v = k === 'home' && typeof l[k] === 'string' ? l[k].replace('/factory/carte', '/factory/map') : l[k];
      if (valid(k, v)) out[k] = v;
    }
  return out as Prefs;
}

/** Fusionne une modification ; `null` rend la valeur par défaut. */
export function mergePatch(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...base, ...patch };
  for (const k of Object.keys(out)) if (out[k] === null) delete out[k];
  return out;
}

/** Anciens réglages gardés par le navigateur (avant les préférences de compte), différents des défauts. */
export function legacyPrefs(get: (k: string) => string | null): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    mapScale: Number(get('sfadmin.mapScale')) || undefined,
    mapLabels: get('sfadmin.mapLabels') ?? undefined,
    mapGroup: get('sfadmin.mapGroup') === 'off' ? false : undefined,
    mapLegend: get('sfadmin.mapLegend') === 'closed' ? false : undefined,
    player: get('sfadmin.mapPlayer') || undefined,
    navCollapsed: get('sfadmin.navCollapsed') === '1' ? true : undefined,
    textSize: get('sfadmin.textSize') ?? undefined,
  };
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) => v !== undefined && valid(k as PrefKey, v) && v !== DEFAULTS[k as PrefKey]));
}

export const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
