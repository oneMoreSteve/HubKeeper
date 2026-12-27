/**
 * Schémas tolérants des endpoints FRM utilisés par les vues V4
 * (objectifs, stocks, logistique, ressources, journal, carte).
 */
import { z } from 'zod';

const num = z.coerce.number().catch(0);
const str = z.coerce.string().catch('');
const bool = z.coerce.boolean().catch(false);

export const xyzSchema = z.object({ x: num.default(0), y: num.default(0), z: num.default(0) }).partial().passthrough();

export const itemAmountSchema = z
  .object({ Name: str.default(''), ClassName: str.default(''), Amount: num.default(0), MaxAmount: num.default(0) })
  .passthrough();

export const costItemSchema = itemAmountSchema.extend({ RemainingCost: num.default(0), TotalCost: num.default(0) });

export const schematicSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    ClassName: str.default(''),
    TechTier: num.default(0),
    Type: str.default(''),
    Locked: bool.default(false),
    Purchased: bool.default(false),
    DepLocked: bool.default(false),
    Cost: z.array(costItemSchema).catch([]).default([]),
  })
  .passthrough();
export type FrmSchematic = z.infer<typeof schematicSchema>;

export const hubSchema = z
  .object({
    ID: str.default(''),
    HasActiveMilestone: bool.default(false),
    ActiveMilestone: schematicSchema.optional().catch(undefined),
    ShipDock: bool.default(true),
    ShipReturn: str.default(''),
    SchName: str.default(''),
  })
  .passthrough();
export type FrmHub = z.infer<typeof hubSchema>;

export const elevatorSchema = z
  .object({
    ID: str.default(''),
    CurrentPhase: z.array(costItemSchema).catch([]).default([]),
    FullyUpgraded: bool.default(false),
    UpgradeReady: bool.default(false),
  })
  .passthrough();
export type FrmElevator = z.infer<typeof elevatorSchema>;

export const cloudItemSchema = itemAmountSchema.extend({ Limit: num.optional() });
export type FrmCloudItem = z.infer<typeof cloudItemSchema>;

export const storageSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    ClassName: str.default(''),
    Inventory: z.array(itemAmountSchema).catch([]).default([]),
    Slots: num.default(0),
    SlotsUsed: num.default(0),
  })
  .passthrough();
export type FrmStorage = z.infer<typeof storageSchema>;

export const trainSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    ClassName: str.default(''),
    ForwardSpeed: num.default(0),
    TrainStation: str.default(''),
    Derailed: bool.default(false),
    PendingDerail: bool.default(false),
    Status: str.default(''),
    TimeTable: z.array(z.object({ StationName: str.default('') }).passthrough()).catch([]).default([]),
    TimeTableIndex: num.default(0),
    SelfDriving: str.default('SDLE_NoError'),
    Docking: str.default(''),
    Path: str.default('PDE_NoError'),
    PayloadMass: num.default(0),
    MaxPayloadMass: num.default(0),
  })
  .passthrough();
export type FrmTrain = z.infer<typeof trainSchema>;

export const trainStationSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    TransferRate: num.default(0),
    InflowRate: num.default(0),
    OutflowRate: num.default(0),
    CargoInventory: z.array(z.object({}).passthrough()).catch([]).default([]),
  })
  .passthrough();
export type FrmTrainStation = z.infer<typeof trainStationSchema>;

export const droneSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    HomeStation: str.default(''),
    PairedStation: str.default(''),
    CurrentDestination: str.default(''),
    FlyingSpeed: num.default(0),
    CurrentFlyingMode: str.default(''),
  })
  .passthrough();
export type FrmDrone = z.infer<typeof droneSchema>;

export const droneStationSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    PairedStation: str.default(''),
    DroneStatus: str.default(''),
    AvgRndTrip: str.default(''),
    AvgIncRate: num.default(0),
    AvgOutRate: num.default(0),
    FuelInventory: z.array(itemAmountSchema).catch([]).default([]),
  })
  .passthrough();
export type FrmDroneStation = z.infer<typeof droneStationSchema>;

export const vehicleSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    ClassName: str.default(''),
    PathName: str.default(''),
    NextStop: str.default(''),
    AutoPilotStatus: str.default('None'),
    Driver: str.default(''),
    ForwardSpeed: num.default(0),
    Autopilot: bool.default(false),
    HasFuel: bool.default(true),
    FuelInventory: z.array(itemAmountSchema).catch([]).default([]),
  })
  .passthrough();
export type FrmVehicle = z.infer<typeof vehicleSchema>;

export const truckStationSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    DockVehicleCount: num.default(0),
    LoadMode: str.default(''),
    StationStatus: str.default(''),
    TransferRate: num.default(0),
    MaxTransferRate: num.default(0),
  })
  .passthrough();
export type FrmTruckStation = z.infer<typeof truckStationSchema>;

export const extractorSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    ClassName: str.default(''),
    Recipe: str.default(''),
    RecipeClassName: str.default(''),
    production: z
      .array(z.object({ Name: str.default(''), ClassName: str.default(''), CurrentProd: num.default(0), MaxProd: num.default(0), ProdPercent: num.default(0) }).passthrough())
      .catch([])
      .default([]),
    ManuSpeed: num.default(100),
    IsConfigured: bool.default(true),
    IsProducing: bool.default(false),
    IsPaused: bool.default(false),
  })
  .passthrough();
export type FrmExtractor = z.infer<typeof extractorSchema>;

export const resourceNodeSchema = z
  .object({
    ID: str.default(''),
    Name: str.default(''),
    ClassName: str.default(''),
    Purity: str.default(''),
    ResourceForm: str.default(''),
    NodeType: str.default('Node'),
    Exploited: bool.default(false),
  })
  .passthrough();
export type FrmResourceNode = z.infer<typeof resourceNodeSchema>;

export const chatSchema = z
  .object({ TimeStamp: num.default(0), ServerTimeStamp: num.default(0), Sender: str.default(''), Type: str.default(''), Message: str.default('') })
  .passthrough();
export type FrmChat = z.infer<typeof chatSchema>;

/** Coordonnées d'un acteur FRM : `location`, sinon `features.geometry.coordinates`. */
export function locOf(raw: unknown): { x: number; y: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { location?: { x?: unknown; y?: unknown }; features?: { geometry?: { coordinates?: { x?: unknown; y?: unknown } } } };
  const c = r.location ?? r.features?.geometry?.coordinates;
  if (!c) return null;
  const x = Number(c.x);
  const y = Number(c.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return null;
  return { x, y };
}
