import { FR_NAMES } from './frNames.js';
import { FR_TEXTS } from './frTexts.js';

/**
 * The server always speaks English: its texts and the game's names are translated where they are shown,
 * in the browser (each person has their own language) or in outgoing notifications (LANGUAGE setting).
 * This file is shared with the web interface and must not import anything from Node.
 */

/** Manual fixes and additions (names shown by the game that are missing from the wiki or differ). */
const EXTRA: Record<string, string> = {
  Pure: 'Pur',
  Impure: 'Impur',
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

const names = new Map<string, string>([...Object.entries(FR_NAMES), ...Object.entries(EXTRA)]);
const lower = new Map<string, string>([...names].map(([k, v]) => [k.toLowerCase(), v]));
const ALTERNATE = /^Alternate:\s*/i;

/** Official French name of a game item, building or recipe; falls back to the original name. */
export function frName(name: string): string {
  if (!name) return name;
  const direct = names.get(name) ?? lower.get(name.toLowerCase());
  // A name written in lower case inside a sentence stays in lower case.
  if (direct) return name === name.toLowerCase() && name !== name.toUpperCase() ? direct.toLowerCase() : direct;
  if (ALTERNATE.test(name) && !/ [·—] /.test(name)) return `Alternative : ${frName(name.replace(ALTERNATE, ''))}`;
  const paren = /^(.+?) \((.+)\)$/.exec(name);
  if (paren) {
    const [a, b] = [frName(paren[1]!), frName(paren[2]!)];
    if (a !== paren[1] || b !== paren[2]) return `${a} (${b})`;
  }
  return name;
}

const enNames = new Map<string, string>([...names].map(([en, fr]) => [fr, en]));
/** English name for a French one (history recorded by versions that stored French names). */
export const enName = (fr: string): string => (names.has(fr) ? fr : enNames.get(fr) ?? fr);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PARAM = /\{(\d+)\}/g;
const templates = Object.entries(FR_TEXTS)
  .filter(([en]) => /\{\d+\}/.test(en))
  .map(([en, fr]) => ({
    re: new RegExp(`^${en.split(/\{\d+\}/).map(escape).join('([\\s\\S]*?)')}$`),
    order: [...en.matchAll(PARAM)].map((m) => Number(m[1])),
    weight: en.replace(PARAM, '').length,
    fr,
  }))
  .sort((a, b) => b.weight - a.weight);
/** Texts reused in lower case in the middle of a sentence. */
const lowerTexts = new Map(Object.entries(FR_TEXTS).filter(([en]) => !en.includes('{')).map(([en, fr]) => [en.toLowerCase(), fr.toLowerCase()]));
const SEPARATORS = [' — ', ' · ', ', '];

const cache = new Map<string, string>();
/** Translates a text produced by the server (or a game name) into French; unknown text is returned as is. */
export function toFrench(text: string): string {
  if (!/[A-Za-z]/.test(text) || text.length > 2_000) return text;
  const hit = cache.get(text);
  if (hit !== undefined) return hit;
  const out = compute(text);
  if (cache.size > 5_000) cache.clear();
  cache.set(text, out);
  return out;
}

function compute(text: string): string {
  const exact = FR_TEXTS[text];
  if (exact !== undefined) return exact;
  const name = frName(text);
  if (name !== text) return name;
  const lowered = lowerTexts.get(text);
  if (lowered !== undefined) return lowered;
  const count = /^(\d+) × (.+)$/.exec(text);
  if (count) return `${count[1]} × ${toFrench(count[2]!)}`;
  // Automatic factory names only: "Main factory" may be a name chosen by a player.
  const factory = /^(.+) factory$/.exec(text)?.[1];
  if (factory && lower.has(factory.toLowerCase())) return `Usine ${frName(factory)}`;
  for (const t of templates) {
    const m = t.re.exec(text);
    // A part that swallows a separator means the template matched across two texts.
    if (!m || m.slice(1).some((v, i) => v.endsWith(':') || (i === 0 && v.includes(' · ')))) continue;
    const values = new Map(t.order.map((n, i) => [n, m[i + 1]!]));
    // French agrees more words than English: a missing part takes the plural mark already found.
    const plural = [...values.values()].find((v) => v === '' || v === 's') ?? '';
    return t.fr.replace(PARAM, (_, n: string) => {
      const v = values.get(Number(n));
      return v === undefined ? plural : toFrench(v);
    });
  }
  for (const sep of SEPARATORS) {
    if (!text.includes(sep)) continue;
    const parts = text.split(sep);
    const done = parts.map(toFrench);
    if (done.some((p, i) => p !== parts[i])) return done.join(sep);
  }
  const colon = text.indexOf(': ');
  if (colon > 0) {
    const [a, b] = [text.slice(0, colon), text.slice(colon + 2)];
    return `${toFrench(a)} : ${toFrench(b)}`;
  }
  return text;
}

/** Keys that hold identifiers or words written by people: never translated. */
const KEEP = new Set(['id', 'key', 'className', 'b', 'c', 'k', 's', 'player', 'playerName', 'sender', 'text', 'actor', 'user', 'username', 'displayName', 'sessionName', 'saveName', 'activeSessionName', 'autoLoadSessionName', 'loadingTarget', 'url', 'by', 'at', 'since', 'code', 'pr', 'pu', 'purity', 'problem', 'problems', 'status', 'state', 'priority', 'level', 'kind', 'category', 'role', 'availability', 'activeSchematic', 'gamePhase', 'authorName', 'driver']);

/** Translates every text of an API response, in place. */
export function localizeDeep<T>(value: T, translate: (s: string) => string): T {
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      if (typeof v === 'string') value[i] = translate(v);
      else localizeDeep(v, translate);
    });
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (o.kind === 'chat' || o.k === 'player') return value;
    for (const [k, v] of Object.entries(o)) {
      if (KEEP.has(k)) continue;
      if (typeof v === 'string') o[k] = translate(v);
      else if (v && typeof v === 'object') localizeDeep(v, translate);
    }
  }
  return value;
}
