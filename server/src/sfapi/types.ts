import { z } from 'zod';

export const PRIVILEGE_LEVELS = ['NotAuthenticated', 'Client', 'Administrator', 'InitialAdmin', 'APIToken'] as const;
export type PrivilegeLevel = (typeof PRIVILEGE_LEVELS)[number];

export const healthCheckSchema = z.object({
  health: z.string(),
  serverCustomData: z.string().default(''),
});
export type HealthCheck = z.infer<typeof healthCheckSchema>;

export const serverGameStateSchema = z.object({
  activeSessionName: z.string().default(''),
  numConnectedPlayers: z.number().default(0),
  playerLimit: z.number().default(0),
  techTier: z.number().default(0),
  activeSchematic: z.string().default(''),
  gamePhase: z.string().default(''),
  isGameRunning: z.boolean().default(false),
  totalGameDuration: z.number().default(0),
  isGamePaused: z.boolean().default(false),
  averageTickRate: z.number().default(0),
  autoLoadSessionName: z.string().default(''),
});
export type ServerGameState = z.infer<typeof serverGameStateSchema>;

export const queryServerStateSchema = z.object({ serverGameState: serverGameStateSchema });

export const saveHeaderSchema = z.object({
  saveVersion: z.number().default(0),
  buildVersion: z.number().default(0),
  saveName: z.string(),
  mapName: z.string().default(''),
  mapOptions: z.string().default(''),
  sessionName: z.string().default(''),
  playDurationSeconds: z.number().default(0),
  saveDateTime: z.string().default(''),
  isModdedSave: z.boolean().default(false),
  isEditedSave: z.boolean().default(false),
  isCreativeModeEnabled: z.boolean().default(false),
});
export type SaveHeader = z.infer<typeof saveHeaderSchema>;

export const sessionSaveStructSchema = z.object({
  sessionName: z.string(),
  saveHeaders: z.array(saveHeaderSchema).default([]),
});
export type SessionSaveStruct = z.infer<typeof sessionSaveStructSchema>;

export const enumerateSessionsSchema = z.object({
  sessions: z.array(sessionSaveStructSchema).default([]),
  currentSessionIndex: z.number().default(-1),
});
export type EnumerateSessions = z.infer<typeof enumerateSessionsSchema>;

export const runCommandSchema = z.object({
  commandResult: z.string().default(''),
  returnValue: z.boolean().default(false),
});
export type RunCommandResult = z.infer<typeof runCommandSchema>;

export const serverOptionsSchema = z.object({
  serverOptions: z.record(z.string(), z.string()).default({}),
  pendingServerOptions: z.record(z.string(), z.string()).default({}),
});
export type ServerOptions = z.infer<typeof serverOptionsSchema>;

export const passwordLoginSchema = z.object({ authenticationToken: z.string() });

export interface FileResponse {
  body: ReadableStream<Uint8Array>;
  contentType: string;
  contentDisposition: string | null;
  contentLength: number | null;
}
