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
      alerts.push({ key: `fuse:${c.groupId}`, level: 'critical', title: `Fusible grillé — réseau ${c.groupId}`, message: 'Le réseau électrique est coupé : toutes les machines qui y sont reliées sont à l’arrêt. Réarmez le fusible en jeu (ou via un interrupteur).', since: now, notify: true });
    } else if (c.maxConsumed > 0 && c.capacity > 0 && c.maxConsumed > c.capacity && (!c.battery || c.battery.percent <= 0)) {
      alerts.push({ key: `deficit:${c.groupId}`, level: 'warning', title: `Demande supérieure à la capacité — réseau ${c.groupId}`, message: `${Math.round(c.maxConsumed)} MW demandés pour ${Math.round(c.capacity)} MW disponibles : risque de disjonction.`, since: now, notify: true });
    }
    if (c.battery && c.battery.percent < 20 && c.battery.differential < 0) {
      alerts.push({ key: `battery:${c.groupId}`, level: 'warning', title: `Batteries à ${Math.round(c.battery.percent)} % — réseau ${c.groupId}`, message: `Les batteries se déchargent (vides dans ${c.battery.timeEmpty}).`, since: now, notify: true });
    }
  }
  for (const g of s.generators) {
    if (g.type === 'geothermal' || g.type === 'other') continue;
    if (g.fuelAmount <= 0 && !g.isPaused) {
      alerts.push({ key: `fuel:${g.id}`, level: 'warning', title: `${g.name} sans carburant`, message: `Générateur ${g.type === 'nuclear' ? 'nucléaire' : g.type === 'coal' ? 'à charbon' : g.type === 'fuel' ? 'à fioul' : 'à biomasse'} à l’arrêt faute de carburant (réseau ${g.circuitId}).`, since: now, notify: true });
    }
    if (g.nuclearWarning && g.nuclearWarning.toLowerCase() !== 'none' && g.nuclearWarning !== '') {
      alerts.push({ key: `nuclear:${g.id}`, level: 'critical', title: `${g.name} : alarme nucléaire`, message: g.nuclearWarning, since: now, notify: true });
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
        title: `${stopped.length} machine${stopped.length > 1 ? 's' : ''} à l’arrêt`,
        message: [noInput > 0 ? `${noInput} sans ingrédient` : null, outputFull > 0 ? `${outputFull} sortie pleine` : null].filter(Boolean).join(', ') || 'Cause indéterminée',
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
