import type { MachineProblem, MachineView } from '../../api/types';
import { tx } from '../../i18n';

export type TileStatus = 'ok' | 'slow' | 'stopped' | 'no_power' | 'paused' | 'unconfigured';

export const TILE_LABEL: Record<TileStatus, string> = {
  ok: tx('Producing'),
  slow: tx('Slowed down'),
  stopped: tx('Stopped'),
  no_power: tx('No power'),
  paused: tx('Paused'),
  unconfigured: tx('No recipe'),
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
  no_input: tx('missing ingredient'),
  output_full: tx('output full'),
  no_power: tx('no power'),
  paused: tx('paused'),
  unconfigured: tx('no recipe'),
  slow: tx('underfed'),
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
