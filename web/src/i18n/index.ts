import { localizeDeep, toFrench } from '../../../server/src/i18n/translate';
import { FR } from './fr';

export type Lang = 'en' | 'fr';
export type LangPref = 'auto' | Lang;
const KEY = 'sfadmin.lang';

const isPref = (v: unknown): v is LangPref => v === 'auto' || v === 'en' || v === 'fr';
function stored(): LangPref {
  try {
    const v = localStorage.getItem(KEY);
    return isPref(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}
/** "auto" follows the browser: French if it is in French, otherwise English (always English in the tests). */
const resolve = (p: LangPref): Lang => (p !== 'auto' ? p : import.meta.env.MODE !== 'test' && typeof navigator !== 'undefined' && /^fr\b/i.test(navigator.language ?? '') ? 'fr' : 'en');

/** Language of this page. Fixed when it loads: changing it reloads the page. */
export const LANG: Lang = resolve(stored());
/** Colon between two parts: French puts a space before it. */
export const COLON = LANG === 'fr' ? ' : ' : ': ';
export const LOCALE = LANG === 'fr' ? 'fr-FR' : 'en-GB';
if (typeof document !== 'undefined') document.documentElement.lang = LANG;

/** Applies the language chosen in the preferences. */
export function applyLang(pref: string): void {
  if (!isPref(pref)) return;
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    return;
  }
  // Read back, so that a browser without storage never reloads in a loop.
  if (resolve(stored()) !== LANG) window.location.reload();
}

type Param = string | number | boolean | null | undefined;
/**
 * Text in the page's language. The key is the English text; {0}, {1}… are replaced by the parameters.
 * {1|a|b} gives "a" if parameter 1 is not empty, "b" otherwise.
 */
export function tx(key: string, ...params: Param[]): string {
  const text = (LANG === 'fr' ? FR[key] : undefined) ?? key.replace(/#\d$/, '');
  return text.replace(/\{(\d+)(?:\|([^}|]*)(?:\|([^}]*))?)?\}/g, (_, n: string, yes?: string, no?: string) => {
    const p = params[Number(n)];
    const v = p === null || p === undefined || typeof p === 'boolean' ? '' : String(p);
    return yes === undefined ? v : v ? yes : no ?? '';
  });
}

/** Plural mark: "s" from 2 in French, for everything but 1 in English. */
export const pl = (n: number): string => ((LANG === 'fr' ? n > 1 : n !== 1) ? 's' : '');

/** Text or game name received from the server. */
export const tr = (text: string): string => (LANG === 'fr' ? toFrench(text) : text);

/** Responses that hold only file names, logs or words written by people (the history is translated by its view). */
const RAW = /^\/api\/(auth|saves|backups|mods|console|docker|factory\/(history|notes))\b/;
export function localize<T>(path: string, data: T): T {
  if (LANG !== 'fr') return data;
  if (!RAW.test(path)) return localizeDeep(data, toFrench);
  // Even there, the explanation of a problem comes from the server.
  const o = data as { reason?: unknown; error?: unknown } | null;
  if (typeof o?.reason === 'string') o.reason = toFrench(o.reason);
  if (typeof o?.error === 'string') o.error = toFrench(o.error);
  return data;
}
