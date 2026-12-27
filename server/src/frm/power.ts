import type { CircuitView } from './types.js';

/**
 * Prévision d'un réseau électrique : un réseau qui puise dans ses batteries
 * fait sauter son fusible quand elles sont vides. On estime ce moment pour prévenir avant.
 */
export interface PowerForecast {
  /** Minutes avant batteries vides (donc fusible), si le réseau puise dedans. */
  minutesLeft: number | null;
  /** Ce que les batteries compensent (MW). */
  deficit: number;
  /** critical : moins de 5 min ; soon : moins de 15 min. */
  level: 'ok' | 'soon' | 'critical';
}

export const CRITICAL_MIN = 5;
export const SOON_MIN = 15;

/** « HH:MM:SS » (format FRM) → minutes ; null si vide ou nul. */
export function parseDurationMin(s: string | undefined | null): number | null {
  const m = String(s ?? '').match(/^(\d+):(\d{1,2}):(\d{1,2})$/);
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60;
  return min > 0 ? min : null;
}

export function forecastCircuit(c: Pick<CircuitView, 'battery' | 'fuseTriggered'>): PowerForecast {
  const b = c.battery;
  if (c.fuseTriggered || !b || b.differential >= 0) return { minutesLeft: null, deficit: 0, level: 'ok' };
  const deficit = -b.differential;
  // Durée donnée par FRM, sinon calculée : énergie restante (MWh) / déficit (MW).
  const computed = b.capacity > 0 && deficit > 0 ? ((b.capacity * b.percent) / 100 / deficit) * 60 : null;
  const minutesLeft = parseDurationMin(b.timeEmpty) ?? computed;
  if (minutesLeft === null) return { minutesLeft: null, deficit, level: 'ok' };
  return { minutesLeft, deficit, level: minutesLeft < CRITICAL_MIN ? 'critical' : minutesLeft < SOON_MIN ? 'soon' : 'ok' };
}

/** « ~4 min », « moins d'une minute », « ~1 h 20 ». */
export function formatMinutes(min: number): string {
  if (min < 1) return 'moins d’une minute';
  if (min < 60) return `~${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const r = Math.round(min % 60);
  return `~${h} h${r ? ` ${String(r).padStart(2, '0')}` : ''}`;
}
