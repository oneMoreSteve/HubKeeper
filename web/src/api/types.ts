export interface ApiErrorBody {
  error: { code: string; message: string; httpStatus: number; source: 'game_api' | 'backend' | 'docker'; details?: unknown };
}

export type ServerStatus = 'online' | 'slow' | 'loading' | 'offline';

export interface ServerGameState {
  activeSessionName: string;
  numConnectedPlayers: number;
  playerLimit: number;
  techTier: number;
  activeSchematic: string;
  gamePhase: string;
  isGameRunning: boolean;
  totalGameDuration: number;
  isGamePaused: boolean;
  averageTickRate: number;
  autoLoadSessionName: string;
}

export interface StatusResponse {
  checkedAt: string;
  status: ServerStatus;
  health: { health: string; serverCustomData: string } | null;
  state: ServerGameState | null;
  loadingTarget: string | null;
  error: { code: string; message: string } | null;
  idlePause?: IdlePauseStatus;
  factoryAlerts?: FactoryAlert[];
}

export interface SaveHeader {
  saveVersion: number;
  buildVersion: number;
  saveName: string;
  mapName: string;
  mapOptions: string;
  sessionName: string;
  playDurationSeconds: number;
  saveDateTime: string;
  isModdedSave: boolean;
  isEditedSave: boolean;
  isCreativeModeEnabled: boolean;
}

export interface SessionsResponse {
  sessions: { sessionName: string; saveHeaders: SaveHeader[] }[];
  currentSessionName: string | null;
}

export interface ConsoleRunResponse {
  command: string;
  output: string;
  ok: boolean;
  ranAt: string;
}

export type OptionType = 'boolean' | 'number' | 'select' | 'text';
export interface OptionView {
  key: string;
  label: string;
  description: string;
  type: OptionType;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  choices?: { value: string; label: string }[];
  needsRestart?: boolean;
  value: string;
  pendingValue: string | null;
  known: boolean;
}
export interface OptionsResponse {
  options: OptionView[];
}

export interface ModInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  requiredOnRemote: boolean | null;
  semVersion: string | null;
  uplugin: string;
}
export interface ModsListing {
  available: boolean;
  dir: string;
  reason?: string;
  mods: ModInfo[];
}

export interface BackupEntry {
  name: string;
  kind: 'file' | 'dir';
  size: number;
  mtime: string;
  files: number;
}
export interface BackupsListing {
  available: boolean;
  dir: string;
  reason?: string;
  backups: BackupEntry[];
}

export interface ContainerState {
  name: string;
  image: string;
  status: string;
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  health: string | null;
  restartCount: number;
  tty: boolean;
}
export interface DockerStateResponse {
  enabled: boolean;
  container: string;
  state: ContainerState | null;
}
export interface LogLine {
  stream: 'stdout' | 'stderr';
  text: string;
}

export interface InactivityConfig {
  enabled: boolean;
  minutes: number;
  thresholdPct: number;
}
export interface IdlePauseStatus {
  days: number | null;
  pauseReason: 'idle' | 'inactivity' | null;
  inactivity: InactivityConfig;
  inactiveSince: string | null;
  inactivityAlerted: boolean;
  inactivityPauseAt: string | null;
  activity: { producing: number; configured: number; at: string; pct: number } | null;
  players: number | null;
  lastSeenPlayersAt: string | null;
  managedPause: boolean;
  managedPauseAt: string | null;
  lastCheckAt: string | null;
  lastError: string | null;
  enabled: boolean;
  effectiveDays: number;
  idleSince: string | null;
  pauseAt: string | null;
  running: boolean;
}

// ---- V3 Usine (Ficsit Remote Monitoring)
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
  speed: number;
  somersloops: number;
  powerShards: number;
  inputs: { name: string; className?: string; amount: number; max: number; consumedPerMin: number; maxPerMin: number }[];
  outputs: { name: string; amount: number; max: number; producedPerMin: number; maxPerMin: number }[];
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
  net: number;
}
export interface PlayerView {
  id: string;
  name: string;
  online: boolean;
  hp: number;
  location: { x: number; y: number; z: number } | null;
  heading?: number | null;
  dead?: boolean;
}
export interface SwitchView {
  id: string;
  name: string;
  isOn: boolean;
  priority: number | null;
  isPrioritySwitch: boolean;
}
export type AlertLevel = 'info' | 'warning' | 'critical';
export interface FactoryAlert {
  key: string;
  level: AlertLevel;
  title: string;
  message: string;
  since: string;
  notify: boolean;
}
export interface AlertEvent {
  at: string;
  kind: 'raised' | 'resolved';
  alert: FactoryAlert;
}
interface Stamped<T> {
  data: T;
  at: string;
}
export interface FactoryOverview {
  availability: 'disabled' | 'unknown' | 'available' | 'unavailable';
  reason: string | null;
  lastCheckAt: string | null;
  session: Stamped<{ SessionName: string; PassedDays: number; Hours: number; Minutes: number; IsDay: boolean; TotalPlayDuration?: number }> | null;
  power: Stamped<CircuitView[]> | null;
  generators: Stamped<GeneratorView[]> | null;
  machines: Stamped<{ total: number; producing: number; paused: number; stopped: number; byProblem: Record<string, number> }> | null;
  production: Stamped<ProdStatView[]> | null;
  players: Stamped<PlayerView[]> | null;
  alerts: FactoryAlert[];
  events: AlertEvent[];
  notifierEnabled: boolean;
  live: { active: boolean; powerS: number; factoryS: number; playersS: number };
}

// ---- Comptes
export type Role = 'admin' | 'viewer';
export interface User {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
  weakPassword?: boolean;
  playerName?: string | null;
  /** Préférences d'affichage du compte connecté (absentes pour les autres comptes). */
  prefs?: Record<string, unknown>;
}
export interface Invite {
  id: string;
  name: string;
  playerName: string | null;
  createdAt: string;
  expiresAt: string;
}
export interface MeResponse {
  authenticated: boolean;
  user: User | null;
  /** Aucun compte : l'administrateur reste à créer. */
  setup?: boolean;
}

// ---- Historique
export interface HistorySample {
  t: number;
  on: number;
  pl: number;
  tick: number;
  pz: number;
  prod?: number;
  cons?: number;
  cap?: number;
  batt?: number;
  mp?: number;
  mt?: number;
  it?: Record<string, [number, number]>;
}
export interface HistoryResponse {
  range: '24h' | '7d';
  stepSec: number;
  points: HistorySample[];
  items: string[];
}

// ---- Journal
export type JournalKind = 'server' | 'session' | 'player' | 'progress' | 'alert' | 'chat' | 'save' | 'admin' | 'pause';
export interface JournalEvent {
  id: string;
  at: number;
  kind: JournalKind;
  level: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  detail?: string;
  actor?: string;
}

// ---- Objectifs
export interface CostLine {
  name: string;
  className: string;
  total: number;
  remaining: number;
  delivered: number;
  depot: number;
  containers: number;
  ready: boolean;
}
export interface ObjectivesResponse {
  at: string;
  hub: { name: string; tier: number; type: string; lines: CostLine[]; shipDocked: boolean; shipReturn: string } | null;
  elevator: { lines: CostLine[]; fullyUpgraded: boolean; upgradeReady: boolean } | null;
  tiers: { tier: number; total: number; purchased: number }[];
  counts: { milestones: [number, number]; mam: [number, number]; alternates: [number, number] };
  next: { name: string; tier: number; lines: CostLine[] }[];
}

// ---- Stocks
export interface StocksResponse {
  at: string;
  items: { name: string; className: string; containers: number; depot: number; total: number; where: { id: string; name: string; amount: number }[] }[];
  containers: { id: string; name: string; className: string; slots: number; slotsUsed: number; fill: number; items: { name: string; amount: number }[]; location: { x: number; y: number } | null }[];
  depot: { name: string; className: string; amount: number; limit: number | null; fill: number | null }[];
  summary: { containers: number; nearlyFull: number; empty: number };
}

// ---- Ressources
export type Purity = 'Impure' | 'Normal' | 'Pure';
export interface ResourcesResponse {
  at: string;
  byResource: { name: string; extractors: number; producing: number; current: number; max: number; nodes: { total: number; exploited: number; free: Record<Purity, number> } }[];
  extractors: { id: string; name: string; className: string; resource: string; current: number; max: number; efficiency: number; speed: number; isProducing: boolean; isPaused: boolean; purity: Purity | null; location: { x: number; y: number } | null }[];
}

// ---- Logistique
type Issue = { level: 'warning' | 'critical'; message: string } | null;
type XY = { x: number; y: number } | null;
export interface LogisticsResponse {
  at: string;
  trains: { id: string; name: string; speed: number; nextStation: string; timetable: string[]; stopIndex: number; payload: number | null; docked: boolean; issue: Issue; location: XY }[];
  trainStations: { id: string; name: string; platforms: number; transferRate: number; location: XY }[];
  drones: { id: string; home: string; destination: string; speed: number; mode: string; location: XY }[];
  droneStations: { id: string; name: string; paired: string | null; status: string; roundTrip: string | null; outRate: number; incRate: number; fuel: { name: string; amount: number } | null; issue: Issue; location: XY }[];
  vehicles: { id: string; kind: string; path: string; nextStop: string; speed: number; autopilot: boolean; driver: string; fuel: { name: string; amount: number } | null; issue: Issue; location: XY }[];
  truckStations: { id: string; name: string; status: string; docked: number; loadMode: string; location: XY }[];
  issues: { level: 'warning' | 'critical'; kind: 'train' | 'drone' | 'vehicle'; name: string; message: string }[];
}

// ---- Carte
export type MapKind = 'machine' | 'generator' | 'extractor' | 'storage' | 'train' | 'station' | 'vehicle' | 'drone' | 'player' | 'hub' | 'node';
export type MapState = 'ok' | 'warn' | 'bad' | 'idle' | 'info';
export interface MapPoint {
  id: string;
  k: MapKind;
  x: number;
  y: number;
  s: MapState;
  n: string;
  d?: string;
  c?: string;
  pu?: 'Pure' | 'Normal' | 'Impure';
  pr?: string[];
  /** Classe du bâtiment (lettre du repère sur la carte). */
  b?: string;
  /** Ce que produit le bâtiment (titre sur la carte). */
  p?: string;
  /** Cadence (%) quand il y a un défaut. */
  e?: number;
  /** Réseau électrique, et fusible grillé. */
  g?: number;
  fz?: boolean;
  /** Ingrédients qui manquent ou arrivent trop lentement. */
  q?: string[];
}
export interface MapResponse {
  at: string;
  world: { minX: number; maxX: number; minY: number; maxY: number };
  points: MapPoint[];
}

/** Plan au sol (vue rapprochée) : rectangles centrés (cm, angle en degrés) et tracés plats x, y, x, y… */
export interface PlanBox { id: string; x: number; y: number; w: number; h: number; a: number; z: number }
export interface PlanJoint extends PlanBox { n: string; k: 'splitter' | 'merger' | 'lift' }
export interface PlanLine { id: string; n: string; z: number; pts: number[] }
export interface PlanCable extends PlanLine { g: number | null }
export interface PlanBelt extends PlanLine { mk: number; rate: number; from: string | null; to: string | null; open0: boolean; open1: boolean }
export interface PlanResponse { at: string; boxes: PlanBox[]; joints: PlanJoint[]; belts: PlanBelt[]; cables: PlanCable[]; pipes: PlanLine[]; rails: PlanLine[] }

// ---- Chaînes de production
export interface ChainRecipe {
  key: string;
  label: string;
  machine: string;
  extraction: boolean;
  count: number;
  producing: number;
  efficiency: number;
  problems: number;
  level: number;
  inputs: { item: string; current: number; max: number }[];
  outputs: { item: string; current: number; max: number }[];
}
export interface ChainsResponse {
  at: string | null;
  recipes: ChainRecipe[];
  items: { name: string; produced: number; maxProduced: number; consumed: number; maxConsumed: number; net: number; status: 'ok' | 'short' | 'final' | 'raw'; producers: string[]; consumers: string[] }[];
  edges: { from: string; to: string; item: string; current: number; demand: number; short: boolean }[];
  bottlenecks: { item: string; produced: number; demand: number; deficit: number; consumers: string[] }[];
}

export type TodoPriority = 'critical' | 'high' | 'medium' | 'low';
export interface TodoItem {
  id: string;
  priority: TodoPriority;
  category: 'power' | 'fuel' | 'machines' | 'storage' | 'logistics' | 'explore';
  title: string;
  detail: string;
  location: { x: number; y: number } | null;
  where: string | null;
  count: number;
  spots: { name: string; x: number; y: number }[];
  short: string;
  facts: string[];
  hint: string;
  distanceM: number | null;
  bearing: number | null;
}
export interface TodoResponse {
  at: string | null;
  live: boolean;
  items: TodoItem[];
}

/** Objets à collecter (catalogue appris côté serveur). */
export type CollectibleKind = 'slug1' | 'slug2' | 'slug3' | 'somersloop' | 'mercer' | 'pod';
export interface CollectibleItem {
  id: string;
  kind: CollectibleKind;
  label: string;
  icon: string | null;
  x: number;
  y: number;
  lastSeen: number;
  collected: { at: number; by: 'auto' | 'manual'; user?: string } | null;
  pod: { opened: boolean; item?: { name: string; className: string; amount: number }; power?: number; verdict: { have: number; ready: boolean } | null } | null;
}
export interface CollectiblesResponse {
  at: string;
  items: CollectibleItem[];
  counts: Partial<Record<CollectibleKind, { known: number; collected: number }>>;
}

/** Repères partagés sur la carte. */
export type NoteKind = 'deposit' | 'build' | 'danger' | 'info';
export interface MapNote {
  id: string;
  kind: NoteKind;
  text: string;
  x: number;
  y: number;
  z: number | null;
  author: string;
  authorName: string;
  at: number;
}

/** Fiches joueurs (santé, sessions). */
export interface PlayerCard {
  name: string;
  online: boolean;
  hp: number;
  dead: boolean;
  since: number | null;
  lastSeen: number | null;
  todayMin: number;
  weekMin: number;
  deaths7d: number;
  sessions: { start: number | null; end: number | null; minutes: number | null }[];
}
export interface PlayersResponse {
  at: string | null;
  players: PlayerCard[];
}

/** Logistique entre usines. */
export interface ItemFlow {
  key: string;
  name: string;
  className?: string;
  produced: number;
  consumed: number;
  net: number;
}
export interface FactoryZone {
  id: string;
  name: string;
  custom: boolean;
  x: number;
  y: number;
  count: number;
  kinds: { name: string; count: number }[];
  spots: { name: string; x: number; y: number }[];
  items: ItemFlow[];
  exports: ItemFlow[];
  imports: ItemFlow[];
  starving: { key: string; name: string; machines: number }[];
}
export interface FactoriesResponse {
  at: string | null;
  hub: { x: number; y: number } | null;
  zones: FactoryZone[];
  global: ItemFlow[];
}
