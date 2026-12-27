import type { CircuitView, GeneratorView, MachineView } from '../frm/types.js';
import type { NotifyLevel } from './notifier.js';

export interface Alert {
  key: string;
  level: NotifyLevel;
  title: string;
  message: string;
  since: string;
  /** Vrai si l'alerte mérite une notification (transition) ; faux pour les simples indicateurs. */
  notify: boolean;
}

export interface AlertEvent {
  at: string;
  kind: 'raised' | 'resolved';
  alert: Alert;
}

export interface AlertSnapshot {
  circuits: CircuitView[];
  generators: GeneratorView[];
  machines: MachineView[] | null;
}

/** Calcule les alertes courantes à partir d'un instantané. Pure, testable. */
export function evaluateAlerts(s: AlertSnapshot, now: string): Alert[] {
  const alerts: Alert[] = [];
  for (const c of s.circuits) {
    if (c.fuseTriggered) {
      alerts.push({ key: `fuse:${c.groupId}`, level: 'critical', title: `Fuse blown — grid ${c.groupId}`, message: 'The power grid is down: every machine connected to it is stopped. Reset the fuse in game (or with a switch).', since: now, notify: true });
    } else if (c.maxConsumed > 0 && c.capacity > 0 && c.maxConsumed > c.capacity && (!c.battery || c.battery.percent <= 0)) {
      alerts.push({ key: `deficit:${c.groupId}`, level: 'warning', title: `Demand above capacity — grid ${c.groupId}`, message: `${Math.round(c.maxConsumed)} MW needed for ${Math.round(c.capacity)} MW available: the fuse may blow.`, since: now, notify: true });
    }
    if (c.battery && c.battery.percent < 20 && c.battery.differential < 0) {
      alerts.push({ key: `battery:${c.groupId}`, level: 'warning', title: `Batteries at ${Math.round(c.battery.percent)} % — grid ${c.groupId}`, message: `The batteries are discharging (empty in ${c.battery.timeEmpty}).`, since: now, notify: true });
    }
  }
  for (const g of s.generators) {
    if (g.type === 'geothermal' || g.type === 'other') continue;
    if (g.fuelAmount <= 0 && !g.isPaused) {
      alerts.push({ key: `fuel:${g.id}`, level: 'warning', title: `${g.name} out of fuel`, message: `${g.type === 'nuclear' ? 'Nuclear-powered' : g.type === 'coal' ? 'Coal-powered' : g.type === 'fuel' ? 'Fuel-powered' : 'Biomass-powered'} generator stopped, out of fuel (grid ${g.circuitId}).`, since: now, notify: true });
    }
    if (g.nuclearWarning && g.nuclearWarning.toLowerCase() !== 'none' && g.nuclearWarning !== '') {
      alerts.push({ key: `nuclear:${g.id}`, level: 'critical', title: `${g.name}: nuclear alarm`, message: g.nuclearWarning, since: now, notify: true });
    }
  }
  if (s.machines) {
    const stopped = s.machines.filter((m) => m.isConfigured && !m.isPaused && !m.isProducing && !m.problems.includes('no_power'));
    if (stopped.length > 0) {
      const noInput = stopped.filter((m) => m.problems.includes('no_input')).length;
      const outputFull = stopped.filter((m) => m.problems.includes('output_full')).length;
      alerts.push({
        key: 'machines:stopped',
        level: 'info',
        title: `${stopped.length} machine${stopped.length === 1 ? '' : 's'} stopped`,
        message: [noInput > 0 ? `${noInput} without ingredients` : null, outputFull > 0 ? `${outputFull} with full output` : null].filter(Boolean).join(', ') || 'Unknown cause',
        since: now,
        notify: false,
      });
    }
  }
  return alerts;
}

/** Garde l'état des alertes entre deux évaluations et produit les événements de transition. */
export class AlertEngine {
  private active = new Map<string, Alert>();
  private readonly events: AlertEvent[] = [];
  private readonly maxEvents: number;

  constructor(maxEvents = 200) {
    this.maxEvents = maxEvents;
  }

  update(snapshot: AlertSnapshot, now = new Date().toISOString()): AlertEvent[] {
    const next = evaluateAlerts(snapshot, now);
    const transitions: AlertEvent[] = [];
    const seen = new Set<string>();
    for (const a of next) {
      seen.add(a.key);
      const prev = this.active.get(a.key);
      if (prev) {
        this.active.set(a.key, { ...a, since: prev.since });
      } else {
        this.active.set(a.key, a);
        transitions.push({ at: now, kind: 'raised', alert: a });
      }
    }
    for (const [key, a] of this.active) {
      if (!seen.has(key)) {
        this.active.delete(key);
        transitions.push({ at: now, kind: 'resolved', alert: a });
      }
    }
    for (const t of transitions) {
      this.events.unshift(t);
      if (this.events.length > this.maxEvents) this.events.length = this.maxEvents;
    }
    return transitions;
  }

  current(): Alert[] {
    const order: Record<NotifyLevel, number> = { critical: 0, warning: 1, info: 2 };
    return [...this.active.values()].sort((a, b) => order[a.level] - order[b.level] || a.since.localeCompare(b.since));
  }

  history(limit = 50): AlertEvent[] {
    return this.events.slice(0, limit);
  }
}
