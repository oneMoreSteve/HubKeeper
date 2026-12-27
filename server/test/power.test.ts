import { describe, expect, it } from 'vitest';
import { forecastCircuit, formatMinutes, parseDurationMin } from '../src/frm/power.js';
import { buildTodo } from '../src/frm/todo.js';
import type { CircuitView } from '../src/frm/types.js';

const circuit = (battery: CircuitView['battery'], over: Partial<CircuitView> = {}): CircuitView => ({ groupId: 2, circuits: [2], production: 40, consumed: 140, capacity: 40, maxConsumed: 140, fuseTriggered: false, battery, ...over });

describe('prévision du fusible', () => {
  it('lit les durées FRM', () => {
    expect(parseDurationMin('00:04:30')).toBe(4.5);
    expect(parseDurationMin('01:00:00')).toBe(60);
    expect(parseDurationMin('00:00:00')).toBeNull();
    expect(parseDurationMin('')).toBeNull();
  });

  it('prévient quand les batteries se vident', () => {
    expect(forecastCircuit(circuit({ percent: 30, capacity: 100, differential: -50, timeEmpty: '00:03:00', timeFull: '' }))).toEqual({ minutesLeft: 3, deficit: 50, level: 'critical' });
    expect(forecastCircuit(circuit({ percent: 30, capacity: 100, differential: -50, timeEmpty: '00:10:00', timeFull: '' })).level).toBe('soon');
    expect(forecastCircuit(circuit({ percent: 30, capacity: 100, differential: -50, timeEmpty: '01:10:00', timeFull: '' })).level).toBe('ok');
    // Sans durée FRM : énergie restante / déficit. 10 MWh × 50 % / 100 MW = 3 min.
    expect(forecastCircuit(circuit({ percent: 50, capacity: 10, differential: -100, timeEmpty: '00:00:00', timeFull: '' })).minutesLeft).toBeCloseTo(3);
    expect(forecastCircuit(circuit({ percent: 50, capacity: 10, differential: 20, timeEmpty: '', timeFull: '' })).level).toBe('ok');
    expect(forecastCircuit(circuit(null)).level).toBe('ok');
    expect(forecastCircuit(circuit({ percent: 0, capacity: 10, differential: -100, timeEmpty: '', timeFull: '' }, { fuseTriggered: true })).level).toBe('ok');
  });

  it('formate le délai', () => {
    expect(formatMinutes(0.5)).toBe('moins d’une minute');
    expect(formatMinutes(4.4)).toBe('~4 min');
    expect(formatMinutes(80)).toBe('~1 h 20');
  });

  it('met « fusible dans ~N min » en tête de « À faire »', () => {
    const items = buildTodo({ circuits: [circuit({ percent: 20, capacity: 100, differential: -60, timeEmpty: '00:04:00', timeFull: '' })], generators: [], machines: [] });
    expect(items[0]).toMatchObject({ id: 'fuse-soon:2', priority: 'critical', title: 'Fusible dans ~4 min — réseau 2', facts: ['Réseau 2', 'déficit 60 MW', 'batteries 20 %'] });
    expect(items.some((i) => i.id.startsWith('battery:'))).toBe(false);
  });
});
