import type { MachineProblem, MachineView } from '../../api/types';

export type TileStatus = 'ok' | 'slow' | 'stopped' | 'no_power' | 'paused' | 'unconfigured';

export const TILE_LABEL: Record<TileStatus, string> = {
  ok: 'En production',
  slow: 'Au ralenti',
  stopped: 'À l’arrêt',
  no_power: 'Sans courant',
  paused: 'En pause',
  unconfigured: 'Sans recette',
};

/** Couleurs d'état (rôles réservés au statut, jamais réutilisés pour des séries). */
export const TILE_CLASS: Record<TileStatus, string> = {
  ok: 'bg-emerald-500',
  slow: 'bg-amber-400',
  stopped: 'bg-red-500',
  no_power: 'bg-red-800 ring-1 ring-inset ring-red-400',
  paused: 'bg-zinc-600',
  unconfigured: 'bg-violet-500/70',
};

export const PROBLEM_TEXT: Record<MachineProblem, string> = {
  no_input: 'ingrédient manquant',
  output_full: 'sortie pleine',
  no_power: 'sans courant',
  paused: 'en pause',
  unconfigured: 'sans recette',
  slow: 'sous-alimentée',
};

export function tileStatus(m: MachineView): TileStatus {
  if (!m.isConfigured) return 'unconfigured';
  if (m.problems.includes('no_power')) return 'no_power';
  if (m.isPaused) return 'paused';
  if (m.problems.includes('slow')) return 'slow'; // courte pause entre deux livraisons comprise
  if (m.problems.length) return m.isProducing ? 'slow' : 'stopped';
  return 'ok';
}

/** Nom lisible d'un type de machine à partir de sa classe (Build_ConstructorMk1_C → Constructeur). */
export function machineKind(m: MachineView): string {
  return m.name || m.className.replace(/^Build_|_C$/g, '');
}
