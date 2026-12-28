import { clearDraft } from '../lib/relaunch';
import type { ApiErrorBody } from './types';
import { localize, tr, tx } from '../i18n';

export class ApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly source: ApiErrorBody['error']['source'] | 'network';

  constructor(code: string, message: string, httpStatus: number, source: ApiError['source']) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.source = source;
  }
}

export const UNAUTHENTICATED_EVENT = 'sfadmin:unauthenticated';

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as ApiErrorBody;
    if (body?.error?.code) return new ApiError(body.error.code, tr(body.error.message), res.status, body.error.source);
  } catch {
    /* corps non JSON */
  }
  return new ApiError(`http_${res.status}`, tx('HTTP error {0}', res.status), res.status, 'backend');
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init });
  } catch (err) {
    throw new ApiError('network_error', tx('Backend unreachable: {0}', err instanceof Error ? err.message : String(err)), 0, 'network');
  }
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    window.dispatchEvent(new Event(UNAUTHENTICATED_EVENT));
  }
  if (!res.ok) throw await parseError(res);
  if (init.method && init.method !== 'GET' && path !== '/api/auth/prefs') clearDraft();
  if (res.status === 204) return undefined as T;
  return localize(path, (await res.json()) as T);
}

export function postJson<T>(path: string, body: unknown): Promise<T> {
  return api<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

/** Libellés français des codes d'erreur de l'API du jeu. */
const GAME_ERROR_LABELS: Record<string, string> = {
  server_unreachable: tx('The Satisfactory server is not responding'),
  game_token_refused: tx('The game refuses the access token. In the game: Server Manager, Console tab, command server.GenerateAPIToken. Put the new token in SF_API_TOKEN, then restart HubKeeper.'),
  forbidden: tx('The API token does not have the required permissions'),
  insufficient_scope: tx('The API token does not have the required permissions'),
  save_game_failed: tx('Saving failed'),
  save_game_load_failed: tx('Save not found on the server'),
  file_not_found: tx('Save file not found'),
  invalid_save_game: tx('Save file invalid or corrupted'),
  unsupported_save_game: tx('Save version not supported by the server'),
  file_save_failed: tx('The server could not write the file'),
  enumerate_sessions_failed: tx('Could not list the saves'),
  server_not_claimed: tx('The server has not been claimed yet (ClaimServer)'),
  password_in_use: tx('This password is already used for another role'),
  bad_game_response: tx('Unexpected response from the Satisfactory server'),
  file_too_large: tx('File too large'),
  too_many_requests: tx('Too many attempts, wait a minute'),
  wrong_setup_code: tx('This is not the right code'),
  invalid_password: tx('Incorrect password'),
  invalid_credentials: tx('Incorrect username or password'),
  forbidden_role: tx('Administrators only'),
  wrong_current_password: tx('Current password incorrect'),
  last_admin: tx('At least one administrator must remain'),
  cannot_delete_self: tx('You cannot delete your own account'),
  unauthenticated: tx('Session expired, please sign in again'),
};

/** Le statut du serveur porte son erreur dans la réponse, sans passer par ApiError. */
export const describeStatusError = (error: { code: string; message: string }): string =>
  error.code === 'game_token_refused' ? GAME_ERROR_LABELS.game_token_refused! : error.message;

export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    const label = GAME_ERROR_LABELS[err.code];
    if (label) return err.message && err.message !== err.code && err.source === 'game_api' ? `${label} (${err.message})` : label;
    return err.message || err.code;
  }
  return err instanceof Error ? err.message : String(err);
}
