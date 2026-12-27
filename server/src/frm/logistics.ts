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
  SDLE_NoPower: 'pas de courant',
  SDLE_NoTimeTable: 'pas d’horaire',
  SDLE_InvalidNextStop: 'arrêt suivant invalide',
  SDLE_InvalidLocomotivePlacement: 'locomotive mal placée',
  SDLE_NoPath: 'aucun chemin',
  SDLE_StationUnreachable: 'gare inaccessible',
  SDLE_StationUnreachableWithSignals: 'gare inaccessible (signaux)',
  SDLE_LongWaitAtSignal: 'attente prolongée à un signal',
};
export const DRONE_STATUS: Record<string, string> = {
  'Cannot Unload': 'Déchargement impossible',
  Docked: 'À quai',
  Docking: 'Amarrage',
  'En Route': 'En route',
  Loading: 'Chargement',
  'Not Enough Fuel': 'Carburant insuffisant',
  'No Drone': 'Pas de drone',
  'Taking Off': 'Décollage',
  Unloading: 'Déchargement',
  Unknown: 'Inconnu',
};
const AUTOPILOT: Record<string, string> = {
  'Station Unreachable': 'station inaccessible',
  'Not On-Path': 'hors du trajet',
  'Too Few Stations': 'trop peu de stations',
  'No Fuel': 'plus de carburant',
  Deadlocked: 'bloqué',
};
function vehicleKind(cls: string, name: string): string {
  const c = cls.toLowerCase();
  if (c.includes('truck')) return 'Camion';
  if (c.includes('tractor')) return 'Tracteur';
  if (c.includes('explorer')) return 'Explorateur';
  if (c.includes('factorycart') || c.includes('golfcart')) return 'Chariot';
  if (c.includes('cyber')) return 'Cyber Wagon';
  return name || 'Véhicule';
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
    if (t.Derailed) issue = { level: 'critical', message: 'déraillé' };
    else if (t.PendingDerail) issue = { level: 'critical', message: 'collision imminente' };
    else if (t.SelfDriving && t.SelfDriving !== 'SDLE_NoError' && SELF_DRIVING[t.SelfDriving]) issue = { level: 'warning', message: SELF_DRIVING[t.SelfDriving]! };
    else if (t.Path && t.Path !== 'PDE_NoError') issue = { level: 'warning', message: 'gare suivante inaccessible' };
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
    else if (v.Autopilot && !v.HasFuel) issue = { level: 'warning', message: 'plus de carburant' };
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
