import { TEXT_SIZES } from './textSize';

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
  { v: 0.75, label: 'Petites' },
  { v: 1, label: 'Normales' },
  { v: 1.35, label: 'Grandes' },
  { v: 1.75, label: 'Très grandes' },
];
export const LABELS: Opt<string>[] = [
  { v: 'off', label: 'Aucun' },
  { v: 'type', label: 'Type' },
  { v: 'product', label: 'Produit' },
  { v: 'both', label: 'Les deux' },
];
export const LAYER_OPTS: Opt<string>[] = [
  { v: 'machines', label: 'Machines' },
  { v: 'power', label: 'Générateurs' },
  { v: 'extract', label: 'Extraction' },
  { v: 'storage', label: 'Stockage' },
  { v: 'logistics', label: 'Logistique' },
  { v: 'players', label: 'Joueurs et HUB' },
  { v: 'nodes', label: 'Gisements libres' },
];
export const PLAN_OPTS: Opt<string>[] = [
  { v: 'belts', label: 'Convoyeurs' },
  { v: 'pipes', label: 'Tuyaux et rails' },
  { v: 'cables', label: 'Réseaux électriques' },
];
export const PURITY_OPTS: Opt<string>[] = [
  { v: 'Pure', label: 'Purs' },
  { v: 'Normal', label: 'Normaux' },
  { v: 'Impure', label: 'Impurs' },
];
export const COLLECT_OPTS: Opt<string>[] = [
  { v: 'slugs', label: 'Limaces' },
  { v: 'somersloop', label: 'Somersloops' },
  { v: 'mercer', label: 'Sphères de Mercer' },
  { v: 'pod', label: 'Modules de largage' },
];
export const START_OPTS: Opt<string>[] = [
  { v: 'last', label: 'Comme la dernière fois' },
  { v: 'player', label: 'Suivre mon joueur' },
  { v: 'auto', label: 'Auto (tous les joueurs)' },
  { v: 'factory', label: 'Usine entière' },
];
export const AUTO_KM_OPTS: Opt<number>[] = [
  { v: 0.5, label: '500 m' },
  { v: 1, label: '1 km' },
  { v: 2, label: '2 km' },
  { v: 5, label: '5 km' },
  { v: 0, label: 'Sans limite' },
];
export const BELL_OPTS: Opt<string>[] = [
  { v: 'no_power', label: 'Sans courant' },
  { v: 'no_fuel', label: 'Sans carburant' },
  { v: 'no_input', label: 'Sans ingrédient' },
  { v: 'derailed', label: 'Trains déraillés' },
  { v: 'slow', label: 'Sous-alimentées' },
  { v: 'output_full', label: 'Sorties pleines' },
];
export const DELAY_OPTS: Opt<number>[] = [
  { v: 1, label: '1 min' },
  { v: 3, label: '3 min' },
  { v: 5, label: '5 min' },
  { v: 10, label: '10 min' },
];
export const JOURNAL_OPTS: Opt<string>[] = [
  { v: 'alert', label: 'Alertes électriques et usine' },
  { v: 'player', label: 'Joueurs' },
  { v: 'progress', label: 'Progression' },
  { v: 'server', label: 'Serveur et session' },
];
export const HOME_OPTS: Opt<string>[] = [
  { v: '/', label: 'Tableau de bord' },
  { v: '/factory', label: 'Compagnon' },
  { v: '/factory/carte', label: 'Carte' },
  { v: '/factory/carte?plein=1', label: 'Carte en plein écran' },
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
    for (const k of Object.keys(DEFAULTS) as PrefKey[]) if (l && Object.hasOwn(l, k) && valid(k, l[k])) out[k] = l[k];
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
