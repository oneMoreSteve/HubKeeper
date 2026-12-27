import { useFactoryOverview } from '../api/queries';
import { useMe } from './useMe';

export interface MyPlayer {
  name: string;
  x: number;
  y: number;
}

/** Joueur lié au compte connecté, s'il est en ligne et localisé (positions poussées en direct). */
export function useMyPlayer(): MyPlayer | null {
  const me = useMe();
  const overview = useFactoryOverview();
  const name = me?.playerName;
  if (!name) return null;
  const p = overview.data?.players?.data.find((x) => x.name === name && x.online && x.location);
  return p?.location ? { name: p.name, x: p.location.x, y: p.location.y } : null;
}

/** Distance (m) et cap (0 = nord, sens horaire) d'un point depuis une position du monde (X est, Y sud). */
export function relativeTo(from: { x: number; y: number }, to: { x: number; y: number }): { distanceM: number; bearing: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return { distanceM: Math.round(Math.hypot(dx, dy) / 100), bearing: Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360) };
}
