import { FR_NAMES } from './frNames.js';

/**
 * Noms français des objets, bâtiments et fluides du jeu.
 *
 * Le serveur dédié (et donc FRM) ne renvoie que les noms anglais. La table vient des liens
 * interlangues du wiki officiel (scripts/build-fr-names.mjs) ; un nom inconnu reste tel quel.
 */
const table = FR_NAMES;

/** Corrections et ajouts manuels (noms affichés par le jeu absents du wiki ou différents). */
const EXTRA: Record<string, string> = {
  'Coal Generator': 'Générateur à charbon',
  'Fuel Generator': 'Générateur à carburant',
  'Geothermal Generator': 'Générateur géothermique',
  'Nuclear Power Plant': 'Centrale nucléaire',
  'Miner Mk.1': 'Foreuse Mk.1',
  'Miner Mk.2': 'Foreuse Mk.2',
  'Miner Mk.3': 'Foreuse Mk.3',
  'Conveyor Belt Mk.1': 'Convoyeur Mk.1',
  'Water Extractor': 'Extracteur d’eau',
  'Oil Extractor': 'Extracteur de pétrole',
  'Resource Well Pressurizer': 'Pressuriseur de puits de ressources',
  'Resource Well Extractor': 'Extracteur de puits de ressources',
  'Space Elevator': 'Ascenseur spatial',
  HUB: 'HUB',
  'HUB Terminal': 'Terminal du HUB',
  'Blue Power Slug': 'Électrolimace bleue',
  'Yellow Power Slug': 'Électrolimace jaune',
  'Purple Power Slug': 'Électrolimace violette',
  'FICSMAS Gift': 'Cadeau FICSMAS',
  'Part Assembly': 'Assemblage de pièces',
  'N/A': '—',
};

const names = new Map<string, string>([...Object.entries(table), ...Object.entries(EXTRA)]);
const lower = new Map<string, string>([...names].map(([k, v]) => [k.toLowerCase(), v]));
const ALTERNATE = /^Alternate:\s*/i;

/** Traduit un nom anglais du jeu ; repli sur le nom d'origine. */
export function frName(name: string): string {
  if (!name) return name;
  const direct = names.get(name) ?? lower.get(name.toLowerCase());
  if (direct) return direct;
  if (ALTERNATE.test(name)) {
    const rest = name.replace(ALTERNATE, '');
    return `Alternative : ${frName(rest)}`;
  }
  // « Biomass (Leaves) » → « Biomasse (Feuilles) »
  const paren = /^(.+?) \((.+)\)$/.exec(name);
  if (paren) {
    const [a, b] = [frName(paren[1]!), frName(paren[2]!)];
    if (a !== paren[1] || b !== paren[2]) return `${a} (${b})`;
  }
  return name;
}

/** Champs FRM qui portent un nom du jeu (jamais ClassName ni les noms donnés par les joueurs). */
const NAME_KEYS = new Set(['Name', 'Recipe', 'RecipeName', 'ItemName', 'FuelName', 'Product', 'SchName']);

/**
 * Traduit en place, en profondeur, les champs de nom d'une réponse FRM brute.
 * Un nom personnalisé (train, station, joueur) n'est pas dans la table : il reste intact.
 */
export function translateFrm<T>(value: T): T {
  if (Array.isArray(value)) {
    for (const v of value) translateFrm(v);
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string') {
        if (NAME_KEYS.has(k)) o[k] = frName(v);
      } else if (v && typeof v === 'object') translateFrm(v);
    }
  }
  return value;
}

/** Points d'accès dont les noms viennent des joueurs (on n'y touche pas). */
export const UNTRANSLATED_ENDPOINTS = new Set(['getChatMessages', 'getPlayer', 'getSessionInfo']);
