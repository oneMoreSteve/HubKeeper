import { locOf, type FrmDrone, type FrmDroneStation, type FrmTrain, type FrmTrainStation, type FrmTruckStation, type FrmVehicle } from './schemas.js';

export type IssueLevel = 'warning' | 'critical';
export interface LogisticsIssue {
  level: IssueLevel;
  kind: 'train' | 'drone' | 'vehicle';
  name: string;
  message: string;
  location?: { x: number; y: number } | null;
}

const SELF_DRIVING: Record<string, string> = {
  SDLE_NoPower: 'no power',
  SDLE_NoTimeTable: 'no timetable',
  SDLE_InvalidNextStop: 'invalid next stop',
  SDLE_InvalidLocomotivePlacement: 'locomotive facing the wrong way',
  SDLE_NoPath: 'no path',
  SDLE_StationUnreachable: 'station unreachable',
  SDLE_StationUnreachableWithSignals: 'station unreachable (signals)',
  SDLE_LongWaitAtSignal: 'long wait at a signal',
};
export const DRONE_STATUS: Record<string, string> = {
  'Cannot Unload': 'Cannot unload',
  Docked: 'Docked',
  Docking: 'Docking',
  'En Route': 'On the way',
  Loading: 'Loading',
  'Not Enough Fuel': 'Not enough fuel',
  'No Drone': 'No drone',
  'Taking Off': 'Taking off',
  Unloading: 'Unloading',
  Unknown: 'Unknown',
};
const AUTOPILOT: Record<string, string> = {
  'Station Unreachable': 'stop unreachable',
  'Not On-Path': 'off its route',
  'Too Few Stations': 'too few stops',
  'No Fuel': 'out of fuel',
  Deadlocked: 'stuck',
};
function vehicleKind(cls: string, name: string): string {
  const c = cls.toLowerCase();
  if (c.includes('truck')) return 'Truck';
  if (c.includes('tractor')) return 'Tractor';
  if (c.includes('explorer')) return 'Explorer';
  if (c.includes('factorycart') || c.includes('golfcart')) return 'Factory Cart';
  if (c.includes('cyber')) return 'Cyber Wagon';
  return name || 'Vehicle';
}
const fuelOf = (inv: { Name: string; Amount: number }[]) => (inv[0] && inv[0].Amount > 0 ? { name: inv[0].Name, amount: inv[0].Amount } : null);

export function buildLogistics(input: {
  trains: FrmTrain[];
  trainStations: FrmTrainStation[];
  drones: FrmDrone[];
  droneStations: FrmDroneStation[];
  vehicles: FrmVehicle[];
  truckStations: FrmTruckStation[];
}) {
  const issues: LogisticsIssue[] = [];
  const trains = input.trains.map((t) => {
    let issue: { level: IssueLevel; message: string } | null = null;
    if (t.Derailed) issue = { level: 'critical', message: 'derailed' };
    else if (t.PendingDerail) issue = { level: 'critical', message: 'imminent collision' };
    else if (t.SelfDriving && t.SelfDriving !== 'SDLE_NoError' && SELF_DRIVING[t.SelfDriving]) issue = { level: 'warning', message: SELF_DRIVING[t.SelfDriving]! };
    else if (t.Path && t.Path !== 'PDE_NoError') issue = { level: 'warning', message: 'next station unreachable' };
    if (issue) issues.push({ ...issue, kind: 'train', name: t.Name, location: locOf(t) });
    return {
      id: t.ID,
      name: t.Name,
      speed: Math.round(t.ForwardSpeed),
      nextStation: t.TrainStation,
      timetable: t.TimeTable.map((s) => s.StationName),
      stopIndex: t.TimeTableIndex,
      payload: t.MaxPayloadMass > 0 ? Math.round((t.PayloadMass / t.MaxPayloadMass) * 100) : null,
      docked: t.Docking === 'TDS_Docked',
      issue,
      location: locOf(t),
    };
  });
  const droneStations = input.droneStations.map((s) => {
    let issue: { level: IssueLevel; message: string } | null = null;
    if (['Cannot Unload', 'Not Enough Fuel', 'No Drone'].includes(s.DroneStatus)) issue = { level: 'warning', message: (DRONE_STATUS[s.DroneStatus] ?? s.DroneStatus).toLowerCase() };
    if (issue) issues.push({ ...issue, kind: 'drone', name: s.Name, location: locOf(s) });
    return {
      id: s.ID,
      name: s.Name,
      paired: s.PairedStation && s.PairedStation !== 'None' ? s.PairedStation : null,
      status: DRONE_STATUS[s.DroneStatus] ?? s.DroneStatus,
      roundTrip: s.AvgRndTrip && s.AvgRndTrip !== '00:00:00' ? s.AvgRndTrip : null,
      outRate: Math.round(s.AvgOutRate * 10) / 10,
      incRate: Math.round(s.AvgIncRate * 10) / 10,
      fuel: fuelOf(s.FuelInventory),
      issue,
      location: locOf(s),
    };
  });
  const drones = input.drones.map((d) => ({ id: d.ID, home: d.HomeStation, destination: d.CurrentDestination, speed: Math.round(d.FlyingSpeed), mode: d.CurrentFlyingMode, location: locOf(d) }));
  const vehicles = input.vehicles.map((v) => {
    let issue: { level: IssueLevel; message: string } | null = null;
    if (v.Autopilot && v.AutoPilotStatus && v.AutoPilotStatus !== 'None') issue = { level: 'warning', message: AUTOPILOT[v.AutoPilotStatus] ?? v.AutoPilotStatus };
    else if (v.Autopilot && !v.HasFuel) issue = { level: 'warning', message: 'out of fuel' };
    const kind = vehicleKind(v.ClassName, v.Name);
    if (issue) issues.push({ ...issue, kind: 'vehicle', name: `${kind}${v.PathName ? ` (${v.PathName})` : ''}`, location: locOf(v) });
    return { id: v.ID, kind, className: v.ClassName, path: v.PathName, nextStop: v.NextStop, speed: Math.round(v.ForwardSpeed), autopilot: v.Autopilot, driver: v.Driver, fuel: fuelOf(v.FuelInventory), issue, location: locOf(v) };
  });
  return {
    trains,
    trainStations: input.trainStations.map((s) => ({ id: s.ID, name: s.Name, platforms: s.CargoInventory.length, transferRate: Math.round(s.TransferRate * 10) / 10, location: locOf(s) })),
    drones,
    droneStations,
    vehicles,
    truckStations: input.truckStations.map((s) => ({ id: s.ID, name: s.Name, status: s.StationStatus, docked: s.DockVehicleCount, loadMode: s.LoadMode, location: locOf(s) })),
    issues: issues.sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1)),
  };
}
export type LogisticsView = ReturnType<typeof buildLogistics>;
