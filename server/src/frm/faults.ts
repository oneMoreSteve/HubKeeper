import type { FrmFactory, MachineProblem } from './types.js';

/**
 * Types de défaut d'une machine :
 *  - no_power     : plus de courant (fusible, réseau sans production, câble absent) ;
 *  - no_input     : arrêt complet, plus aucun ingrédient n'arrive ;
 *  - slow         : sous-alimentée, elle tourne par à-coups parce qu'un ingrédient arrive trop lentement ;
 *  - output_full  : la production ne s'évacue pas.
 */

/** Cadence en dessous de laquelle une machine est considérée au ralenti (%). */
export const SLOW_BELOW = 90;
/** Sans aucune activité pendant ce temps, une machine sans ingrédient est « à l'arrêt » et non « sous-alimentée ». */
export const STOP_AFTER_MS = 60_000;

/**
 * Sans courant : fusible grillé, aucun réseau, ou machine arrêtée qui ne consomme rien du tout.
 * Une machine alimentée au repos consomme toujours un peu (0,1 MW, vérifié en jeu).
 */
export function hasNoPower(o: { IsProducing: boolean; IsPaused: boolean; PowerInfo?: unknown }): boolean {
  const p = o.PowerInfo as { FuseTriggered?: unknown; CircuitGroupID?: unknown; PowerConsumed?: unknown; MaxPowerConsumed?: unknown } | undefined;
  if (!p) return false;
  if (p.FuseTriggered === true || (typeof p.CircuitGroupID === 'number' ? p.CircuitGroupID : -1) < 0) return true;
  return !o.IsProducing && !o.IsPaused && Number(p.MaxPowerConsumed) > 0 && Number(p.PowerConsumed) === 0;
}

/** Déduit le défaut d'une machine à partir d'un seul relevé FRM. */
export function classifyMachine(m: FrmFactory): { problems: MachineProblem[]; efficiency: number } {
  const raw = m.production.length > 0 ? Math.max(...m.production.map((p) => p.ProdPercent ?? 0)) : m.IsProducing ? 100 : 0;
  const efficiency = Math.round(raw * 10) / 10;
  const as = (...problems: MachineProblem[]) => ({ problems, efficiency });
  if (!m.IsConfigured) return { problems: ['unconfigured'], efficiency: 0 };
  if (m.IsPaused) return hasNoPower(m) ? as('paused', 'no_power') : as('paused');
  if (hasNoPower(m)) return as('no_power');
  if (m.IsProducing && efficiency >= SLOW_BELOW) return as();

  // Le jeu bloque une machine juste avant le plein (99/100) : on compte plein à partir de 95 %.
  const full = m.OutputInventory.some((o) => o.MaxAmount > 0 && o.Amount >= o.MaxAmount * 0.95);
  if (full) return as('output_full');
  const stockOf = (ing: FrmFactory['ingredients'][number]) => m.InputInventory.find((i) => i.ClassName === ing.ClassName || i.Name === ing.Name)?.Amount ?? 0;
  const missing = m.ingredients.some((ing) => stockOf(ing) < Math.max(ing.Amount, 1));
  if (!m.IsProducing && missing) return as('no_input');
  const low = m.ingredients.some((ing) => stockOf(ing) <= ing.Amount * 4);
  if (m.IsProducing && low) return as('slow');
  return as(); // entre deux cycles, ou en train de reprendre sa cadence
}

/**
 * Distingue un arrêt complet d'une pause entre deux livraisons, ce qu'un relevé seul ne permet pas :
 * tant que la machine a produit ou que ses stocks ont bougé depuis moins d'une minute, elle est sous-alimentée.
 */
export class ActivityTracker {
  private seen = new Map<string, { sig: string; at: number }>();

  /** `running` : la partie avance (joueur en ligne). En pause rien ne bouge, donc le temps ne compte pas. */
  refine(m: FrmFactory, c: { problems: MachineProblem[]; efficiency: number }, now: number, running: boolean): MachineProblem[] {
    const sig = [...m.InputInventory, ...m.OutputInventory].map((i) => i.Amount).join(',');
    const prev = this.seen.get(m.ID);
    // Première observation : la cadence moyenne calculée par le jeu dit si la machine tournait récemment.
    const active = prev ? m.IsProducing || prev.sig !== sig || !running : m.IsProducing || c.efficiency > 0;
    const at = active ? now : (prev?.at ?? now - STOP_AFTER_MS);
    this.seen.set(m.ID, { sig, at });
    if (!c.problems.includes('no_input')) return c.problems;
    if (now - at >= STOP_AFTER_MS) return c.problems;
    return c.efficiency >= SLOW_BELOW ? [] : ['slow'];
  }

  /** Oublie les machines démontées. */
  keep(ids: ReadonlySet<string>): void {
    for (const id of this.seen.keys()) if (!ids.has(id)) this.seen.delete(id);
  }
}
