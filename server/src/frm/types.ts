/**
 * Types normalisés des données du mod Ficsit Remote Monitoring (FRM), lues via le port API
 * du serveur dédié (`{"function":"frm","endpoint":"..."}`). Les schémas sont volontairement
 * tolérants : FRM évolue vite et documente ses endpoints partiellement.
 */
import { z } from 'zod';

const num = z.coerce.number().catch(0);
const str = z.coerce.string().catch('');
const bool = z.coerce.boolean().catch(false);

export const locationSchema = z.object({ x: num.default(0), y: num.default(0), z: num.default(0), rotation: num.default(0) }).partial().passthrough();

export const frmItemFlowSchema = z
  .object({
    Name: str.default(''),
    ClassName: str.default(''),
    Amount: num.default(0),
    CurrentProd: num.optional(),
    MaxProd: num.optional(),
    ProdPercent: num.optional(),
    CurrentConsumed: num.optional(),
    MaxConsumed: num.optional(),
    ConsPercent: num.optional(),
  })
  .passthrough();

export const frmInventoryItemSchema = z.object({ Name: str.default(''), ClassName: str.default(''), Amount: num.default(0), MaxAmount: num.default(0) }).passthrough();

export const frmFactorySchema = z
  .object({
    ID: str,
    Name: str.default(''),
    ClassName: str.default(''),
    location: locationSchema.optional(),
    Recipe: str.default(''),
    RecipeClassName: str.default(''),
    production: z.array(frmItemFlowSchema).default([]),
    ingredients: z.array(frmItemFlowSchema).default([]),
    InputInventory: z.array(frmInventoryItemSchema).default([]),
    OutputInventory: z.array(frmInventoryItemSchema).default([]),
    ManuSpeed: num.default(100),
    Somersloops: num.default(0),
    PowerShards: num.default(0),
    IsConfigured: bool.default(true),
    IsProducing: bool.default(false),
    IsPaused: bool.default(false),
    PowerInfo: z
      .object({ CircuitGroupID: num.default(-1), CircuitID: num.default(-1), FuseTriggered: bool.default(false), PowerConsumed: num.default(0), MaxPowerConsumed: num.default(0) })
      .partial()
      .passthrough()
      .optional(),
  })
  .passthrough();
export type FrmFactory = z.infer<typeof frmFactorySchema>;

export const frmPowerSchema = z
  .object({
    CircuitGroupID: num.default(0),
    CircuitID: num.optional(),
    PowerProduction: num.default(0),
    PowerConsumed: num.default(0),
    PowerCapacity: num.default(0),
    PowerMaxConsumed: num.default(0),
    BatteryInput: num.default(0),
    BatteryOutput: num.default(0),
    BatteryDifferential: num.default(0),
    BatteryPercent: num.default(0),
    BatteryCapacity: num.default(0),
    BatteryTimeEmpty: str.default('00:00:00'),
    BatteryTimeFull: str.default('00:00:00'),
    AssociatedCircuits: z.array(num).default([]),
    FuseTriggered: bool.default(false),
  })
  .passthrough();
export type FrmPower = z.infer<typeof frmPowerSchema>;

export const frmGeneratorSchema = z
  .object({
    ID: str,
    Name: str.default(''),
    ClassName: str.default(''),
    location: locationSchema.optional(),
    CircuitID: num.default(-1),
    CircuitGroupID: num.optional(),
    /** FRM récent : le réseau du générateur est ici, plus à la racine. */
    PowerInfo: z.object({ CircuitGroupID: num.optional() }).passthrough().optional().catch(undefined),
    BaseProd: num.default(0),
    RegulatedDemandProd: num.default(0),
    IsFullBlast: bool.default(false),
    CanStart: bool.default(true),
    IsPaused: bool.default(false),
    ProductionCapacity: num.default(0),
    PowerProductionPotential: num.default(0),
    FuelAmount: num.default(0),
    FuelResource: z.unknown().optional(),
    /** Stock réel de carburant (FRM 1.5) ; FuelAmount n'est alors que la fraction de l'unité en cours de combustion. */
    FuelInventory: z.array(z.object({ Name: str.default(''), Amount: num.default(0) }).passthrough()).catch([]).optional(),
    NuclearWarning: str.default(''),
    Supplement: z.object({ Name: str.default(''), Amount: num.default(0), Capacity: num.default(0), PercentFull: num.default(0) }).partial().passthrough().optional(),
    AvailableFuel: z.unknown().optional(),
  })
  .passthrough();
export type FrmGenerator = z.infer<typeof frmGeneratorSchema>;

export const frmProdStatSchema = z
  .object({
    Name: str.default(''),
    ClassName: str.default(''),
    ProdPerMin: str.default(''),
    ProdPercent: num.default(0),
    ConsPercent: num.default(0),
    CurrentProd: num.default(0),
    MaxProd: num.default(0),
    CurrentConsumed: num.default(0),
    MaxConsumed: num.default(0),
    Type: str.default(''),
  })
  .passthrough();
export type FrmProdStat = z.infer<typeof frmProdStatSchema>;

export const frmPlayerSchema = z
  .object({ ID: str, Name: str.default(''), Online: bool.default(false), PlayerHP: num.default(0), Dead: bool.optional(), location: locationSchema.optional() })
  .passthrough();
export type FrmPlayer = z.infer<typeof frmPlayerSchema>;

export const frmSwitchSchema = z
  .object({ ID: str, Name: str.default(''), ClassName: str.default(''), SwitchTag: str.optional(), IsOn: bool.optional(), Status: bool.optional(), Priority: num.optional(), Connected0: num.optional(), Connected1: num.optional(), location: locationSchema.optional() })
  .passthrough();
export type FrmSwitch = z.infer<typeof frmSwitchSchema>;

export const frmSessionInfoSchema = z
  .object({
    SessionName: str.default(''),
    DayLength: num.optional(),
    NightLength: num.optional(),
    PassedDays: num.default(0),
    NumberOfDaysSinceLastDeath: num.optional(),
    Hours: num.default(0),
    Minutes: num.default(0),
    Seconds: num.optional(),
    IsDay: bool.default(true),
    TotalPlayDuration: num.optional(),
    TotalPlayDurationText: str.optional(),
  })
  .passthrough();
export type FrmSessionInfo = z.infer<typeof frmSessionInfoSchema>;

// ------------------------------------------------------------ formes exposées au frontend

export type MachineProblem = 'unconfigured' | 'paused' | 'no_power' | 'output_full' | 'no_input' | 'slow';

export interface MachineView {
  id: string;
  name: string;
  className: string;
  recipe: string;
  product: string;
  efficiency: number;
  isProducing: boolean;
  isPaused: boolean;
  isConfigured: boolean;
  problems: MachineProblem[];
  powerConsumed: number;
  circuitGroupId: number;
  /** Sans courant à cause d'un fusible grillé. */
  fuse?: boolean;
  speed: number;
  somersloops: number;
  powerShards: number;
  inputs: { name: string; className?: string; amount: number; /** Quantité pour un cycle. */ need?: number; max: number; consumedPerMin: number; maxPerMin: number }[];
  outputs: { name: string; className?: string; amount: number; max: number; producedPerMin: number; maxPerMin: number }[];
  location: { x: number; y: number; z: number } | null;
}

export interface CircuitView {
  groupId: number;
  circuits: number[];
  production: number;
  consumed: number;
  capacity: number;
  maxConsumed: number;
  fuseTriggered: boolean;
  battery: { percent: number; capacity: number; differential: number; timeEmpty: string; timeFull: string } | null;
  /** Prévision : minutes avant batteries vides (fusible), déficit compensé, niveau d'alerte. */
  forecast?: { minutesLeft: number | null; deficit: number; level: 'ok' | 'soon' | 'critical' };
}

export interface GeneratorView {
  id: string;
  name: string;
  className: string;
  type: 'biomass' | 'coal' | 'fuel' | 'nuclear' | 'geothermal' | 'other';
  circuitId: number;
  producing: number;
  capacity: number;
  fuelAmount: number;
  fuelName: string;
  canStart: boolean;
  isPaused: boolean;
  fullBlast: boolean;
  supplementPercent: number | null;
  nuclearWarning: string;
  location: { x: number; y: number; z: number } | null;
}

export interface ProdStatView {
  name: string;
  className: string;
  type: string;
  currentProd: number;
  maxProd: number;
  currentConsumed: number;
  maxConsumed: number;
  prodPercent: number;
  consPercent: number;
  /** Production nette par minute (production − consommation). */
  net: number;
}

export interface PlayerView {
  id: string;
  name: string;
  online: boolean;
  hp: number;
  location: { x: number; y: number; z: number } | null;
  /** Orientation de la caméra en cap de boussole (degrés : 0 = nord, 90 = est), si connue. */
  heading?: number | null;
  /** Mort, en attente de réapparition. */
  dead?: boolean;
}

export interface SwitchView {
  id: string;
  name: string;
  isOn: boolean;
  priority: number | null;
  isPrioritySwitch: boolean;
}
