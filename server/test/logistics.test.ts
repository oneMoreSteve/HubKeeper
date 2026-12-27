import { describe, expect, it } from 'vitest';
import { buildLogistics } from '../src/frm/logistics.js';
import { droneStationSchema, trainSchema, vehicleSchema } from '../src/frm/schemas.js';

describe('buildLogistics', () => {
  it('repère trains bloqués ou déraillés, stations de drones et véhicules en panne', () => {
    const v = buildLogistics({
      trains: [
        { ID: 't1', Name: 'Fer', ForwardSpeed: 118.4, TrainStation: 'Factory', TimeTable: [{ StationName: 'Mine' }, { StationName: 'Factory' }], TimeTableIndex: 1, PayloadMass: 35000, MaxPayloadMass: 70000 },
        { ID: 't2', Name: 'Cuivre', SelfDriving: 'SDLE_LongWaitAtSignal' },
        { ID: 't3', Name: 'Coal', Derailed: true },
      ].map((t) => trainSchema.parse(t)),
      trainStations: [],
      drones: [],
      droneStations: [{ ID: 'd1', Name: 'Quartz', DroneStatus: 'Not Enough Fuel', PairedStation: 'None' }].map((d) => droneStationSchema.parse(d)),
      vehicles: [
        { ID: 'v1', Name: 'Tractor', ClassName: 'BP_Tractor_C', Autopilot: true, AutoPilotStatus: 'No Fuel', PathName: 'Soufre → Usine', HasFuel: false },
        { ID: 'v2', Name: 'Explorer', ClassName: 'BP_Explorer_C', Autopilot: false, HasFuel: true, FuelInventory: [{ Name: 'Coal', Amount: 20 }] },
      ].map((x) => vehicleSchema.parse(x)),
      truckStations: [],
    });
    expect(v.trains[0]).toMatchObject({ speed: 118, nextStation: 'Factory', timetable: ['Mine', 'Factory'], stopIndex: 1, payload: 50, issue: null });
    expect(v.issues.map((i) => [i.level, i.kind, i.name, i.message])).toEqual([
      ['critical', 'train', 'Coal', 'derailed'],
      ['warning', 'train', 'Cuivre', 'long wait at a signal'],
      ['warning', 'drone', 'Quartz', 'not enough fuel'],
      ['warning', 'vehicle', 'Tractor (Soufre → Usine)', 'out of fuel'],
    ]);
    expect(v.droneStations[0]!.paired).toBeNull();
    expect(v.vehicles[1]).toMatchObject({ kind: 'Explorer', issue: null, fuel: { name: 'Coal', amount: 20 } });
  });
});
