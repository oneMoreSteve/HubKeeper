
import { tx } from '../i18n';/**
 * Taille du texte de l'interface, propre à chaque appareil (localStorage).
 * Toute l'interface est en rem : changer la taille de base agrandit texte, marges et boutons ensemble.
 */
export const TEXT_SIZES = [
  { key: 'normal', label: 'Normal', scale: 1 },
  { key: 'confort', label: tx('Comfortable'), scale: 1.125 },
  { key: 'grand', label: tx('Large'), scale: 1.25 },
  { key: 'tres-grand', label: tx('Very large'), scale: 1.375 },
] as const;

export type TextSizeKey = (typeof TEXT_SIZES)[number]['key'];

const STORAGE_KEY = 'sfadmin.textSize';

export function getTextSize(): TextSizeKey {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (TEXT_SIZES.some((s) => s.key === v)) return v as TextSizeKey;
  } catch {
    /* stockage indisponible (navigation privée) */
  }
  return 'normal';
}

export function applyTextSize(key: TextSizeKey): void {
  const s = TEXT_SIZES.find((x) => x.key === key) ?? TEXT_SIZES[0];
  document.documentElement.style.fontSize = s.scale === 1 ? '' : `${s.scale * 100}%`;
}

export function setTextSize(key: TextSizeKey): void {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    /* sans stockage, le réglage vaut pour cette visite seulement */
  }
  applyTextSize(key);
}
