import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const schema = z.object({
  // Serveur Satisfactory
  SF_HOST: z.string().min(1, 'SF_HOST is required'),
  SF_PORT: z.coerce.number().int().positive().default(7777),
  SF_API_TOKEN: z.string().min(1, 'SF_API_TOKEN is required'),
  SF_CERT_FINGERPRINT_SHA256: z.string().optional(),
  SF_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  STATUS_TIMEOUT_MS: z.coerce.number().int().positive().default(4_000),
  LOADING_GRACE_MS: z.coerce.number().int().positive().default(180_000),

  // Interface web
  // Compte administrateur créé au premier démarrage (puis géré depuis l'interface)
  ADMIN_PASSWORD: z.string().optional().transform((v) => v || undefined),
  ADMIN_USERNAME: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{1,31}$/, 'Invalid ADMIN_USERNAME').default('admin'),
  ADMIN_DISPLAY_NAME: z.string().trim().min(1).max(40).default('Administrator'),
  /** true : réinitialise le mot de passe du compte ADMIN_USERNAME avec ADMIN_PASSWORD au démarrage. */
  ADMIN_RESET: bool.default(false),
  /** Tentatives de connexion autorisées par minute et par adresse IP. */
  LOGIN_MAX_PER_MINUTE: z.coerce.number().int().min(1).default(5),
  SESSION_SECRET: z.string().min(16).optional().or(z.literal('').transform(() => undefined)),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(168),
  /** Address given in invitations and in the first-start link, when it differs from the one in the browser. */
  PUBLIC_URL: z.string().url().transform((v) => v.replace(/\/+$/, '')).optional().or(z.literal('').transform(() => undefined)),
  COOKIE_SECURE: bool.default(false),
  PORT: z.coerce.number().int().positive().default(3080),
  HOST: z.string().default('0.0.0.0'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(512),
  WEB_DIST: z.string().optional(),
  LOG_LEVEL: z.string().default('info'),

  // Pause automatique différée : jours sans joueur avant d'activer FG.DSAutoPause (0 = désactivé)
  IDLE_PAUSE_DAYS: z.coerce.number().min(0).max(365).default(0),
  IDLE_PAUSE_POLL_MS: z.coerce.number().int().min(5_000).default(60_000),
  STATE_DIR: z.string().optional(),
  /** Intervalle d'échantillonnage de l'historique (s), 0 = désactivé. */
  HISTORY_SAMPLE_S: z.coerce.number().int().min(0).default(60),

  // V3 : mod Ficsit Remote Monitoring via le port API du jeu
  FRM_ENABLED: bool.default(false),
  FRM_TOKEN: z.string().optional(),
  /** Si défini (ex. http://satisfactory-server:8080), FRM est lu par son serveur web au lieu du port de l'API du jeu. */
  FRM_URL: z.string().url().optional().or(z.literal('').transform(() => undefined)),
  FRM_POLL_POWER_S: z.coerce.number().int().min(5).default(15),
  FRM_POLL_FACTORY_S: z.coerce.number().int().min(15).default(60),
  FRM_POLL_PLAYERS_S: z.coerce.number().int().min(5).default(30),
  // Relevés « en direct » quand un joueur est en ligne (0 = garder le rythme normal).
  FRM_LIVE_POWER_S: z.coerce.number().int().min(0).default(3),
  FRM_LIVE_FACTORY_S: z.coerce.number().int().min(0).default(5),
  FRM_LIVE_PLAYERS_S: z.coerce.number().int().min(0).default(5),
  NOTIFY_WEBHOOK_URL: z.string().url().optional().or(z.literal('').transform(() => undefined)),
  NOTIFY_FORMAT: z.enum(['auto', 'discord', 'ntfy', 'json']).default('auto'),
  NOTIFY_LANG: z.enum(['en', 'fr']).default('en'),

  // V2 (facultatif)
  MODS_DIR: z.string().default('/data/mods'),
  BACKUPS_DIR: z.string().default('/data/backups'),
  DOCKER_PROXY_URL: z.string().optional(),
  DOCKER_CONTAINER_NAME: z.string().default('satisfactory-server'),
});

export type Config = z.infer<typeof schema> & { sessionSecret: string; webDist: string; stateDir: string };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration:
${issues}`);
  }
  const cfg = parsed.data;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return {
    ...cfg,
    sessionSecret: cfg.SESSION_SECRET ?? randomBytes(32).toString('hex'),
    webDist: cfg.WEB_DIST ?? path.resolve(here, '../../web/dist'),
    stateDir: cfg.STATE_DIR ?? path.resolve(here, '../../data'),
  };
}
