import type { FastifyInstance } from 'fastify';
import { isTokenRefused } from '../sfapi/errors.js';
import type { Config } from '../config.js';
import type { SatisfactoryClient } from '../sfapi/client.js';
import type { HealthCheck, ServerGameState } from '../sfapi/types.js';
import type { Alert } from '../services/factoryAlerts.js';
import type { FrmService } from '../services/frm.js';
import type { IdlePauseService, IdlePauseStatus } from '../services/idlePause.js';
import type { StatusTracker } from '../services/statusTracker.js';

export type ServerStatus = 'online' | 'slow' | 'loading' | 'offline';

export interface StatusResponse {
  checkedAt: string;
  status: ServerStatus;
  health: HealthCheck | null;
  state: ServerGameState | null;
  loadingTarget: string | null;
  error: { code: string; message: string } | null;
  idlePause?: IdlePauseStatus;
  factoryAlerts?: Alert[];
}

/** Alertes usine + alerte « usine à l'arrêt » de la pause début de partie (bandeau global). */
function factoryAlerts(frm: FrmService | undefined, idle: IdlePauseService | undefined): Alert[] {
  const list = frm?.enabled ? [...frm.currentAlerts()] : [];
  const s = idle?.status();
  if (s?.inactivity.enabled && s.inactiveSince) {
    const min = Math.floor((Date.now() - new Date(s.inactiveSince).getTime()) / 60_000);
    if (min >= s.inactivity.minutes || s.inactivityAlerted) {
      list.unshift({
        key: 'inactivity',
        level: 'warning',
        title: 'The factory has stopped',
        message: `Fewer than ${s.inactivity.thresholdPct} % of machines have been producing for ${min} min${s.players ? ' — player in game, no pause' : ''}.`,
        since: s.inactiveSince,
        notify: false,
      });
    }
  }
  return list;
}

export async function computeStatus(client: SatisfactoryClient, tracker: StatusTracker, timeoutMs: number): Promise<StatusResponse> {
  const checkedAt = new Date().toISOString();
  let health: HealthCheck;
  try {
    health = await client.healthCheck(timeoutMs);
  } catch (err) {
    const loading = tracker.isLoading();
    return {
      checkedAt,
      status: loading ? 'loading' : 'offline',
      health: null,
      state: null,
      loadingTarget: tracker.loadingTarget(),
      error: { code: 'server_unreachable', message: err instanceof Error ? err.message : String(err) },
    };
  }

  let state: ServerGameState | null = null;
  let error: StatusResponse['error'] = null;
  try {
    state = await client.queryServerState(timeoutMs);
  } catch (err) {
    error = { code: isTokenRefused(err) ? 'game_token_refused' : 'query_failed', message: err instanceof Error ? err.message : String(err) };
  }

  if (tracker.isLoading()) {
    // Le serveur répond de nouveau : si la session a changé (ou si on n'a pas de cible), c'est terminé.
    const target = tracker.loadingTarget();
    if (!target || !state || state.isGameRunning) tracker.clear();
  }

  return {
    checkedAt,
    status: tracker.isLoading() ? 'loading' : health.health === 'slow' ? 'slow' : 'online',
    health,
    state,
    loadingTarget: tracker.loadingTarget(),
    error,
  };
}

export default async function statusRoutes(
  app: FastifyInstance,
  opts: { config: Config; client: SatisfactoryClient; tracker: StatusTracker; idlePause?: IdlePauseService; frm?: FrmService },
) {
  app.addHook('preHandler', app.requireAuth);

  app.get('/status', async () => {
    const s = await computeStatus(opts.client, opts.tracker, opts.config.STATUS_TIMEOUT_MS);
    return {
      ...s,
      ...(opts.idlePause ? { idlePause: opts.idlePause.status() } : {}),
      ...(opts.frm?.enabled || opts.idlePause ? { factoryAlerts: factoryAlerts(opts.frm, opts.idlePause) } : {}),
    };
  });

  app.post('/shutdown', { preHandler: app.requireAdmin }, async (req) => {
    await opts.client.shutdown();
    app.journal.add({ kind: 'admin', level: 'warning', title: 'Server stop requested from the portal', actor: req.user?.displayName });
    opts.tracker.markLoading();
    return { ok: true };
  });
}
