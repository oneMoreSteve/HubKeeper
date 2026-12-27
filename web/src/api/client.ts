import { clearDraft } from '../lib/relaunch';
import type { ApiErrorBody } from './types';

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
    if (body?.error?.code) return new ApiError(body.error.code, body.error.message, res.status, body.error.source);
  } catch {
    /* corps non JSON */
  }
  return new ApiError(`http_${res.status}`, `Erreur HTTP ${res.status}`, res.status, 'backend');
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init });
  } catch (err) {
    throw new ApiError('network_error', `Backend injoignable : ${err instanceof Error ? err.message : String(err)}`, 0, 'network');
  }
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    window.dispatchEvent(new Event(UNAUTHENTICATED_EVENT));
  }
  if (!res.ok) throw await parseError(res);
  if (init.method && init.method !== 'GET' && path !== '/api/auth/prefs') clearDraft();
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function postJson<T>(path: string, body: unknown): Promise<T> {
  return api<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

/** Libellés français des codes d'erreur de l'API du jeu. */
const GAME_ERROR_LABELS: Record<string, string> = {
  server_unreachable: 'Le serveur Satisfactory ne répond pas',
  unauthorized: 'Token API refusé par le serveur (SF_API_TOKEN invalide ou révoqué)',
  forbidden: 'Le token API n’a pas les droits nécessaires',
  insufficient_scope: 'Le token API n’a pas les droits nécessaires',
  save_game_failed: 'La sauvegarde a échoué',
  save_game_load_failed: 'Sauvegarde introuvable sur le serveur',
  file_not_found: 'Fichier de sauvegarde introuvable',
  invalid_save_game: 'Fichier de sauvegarde invalide ou corrompu',
  unsupported_save_game: 'Version de sauvegarde non prise en charge par le serveur',
  file_save_failed: 'Le serveur n’a pas pu écrire le fichier',
  enumerate_sessions_failed: 'Impossible de lister les sauvegardes',
  server_not_claimed: 'Le serveur n’a pas encore été revendiqué (ClaimServer)',
  password_in_use: 'Ce mot de passe est déjà utilisé pour un autre rôle',
  bad_game_response: 'Réponse inattendue du serveur Satisfactory',
  file_too_large: 'Fichier trop volumineux',
  too_many_requests: 'Trop de tentatives, patientez une minute',
  invalid_password: 'Mot de passe incorrect',
  invalid_credentials: 'Identifiant ou mot de passe incorrect',
  forbidden_role: 'Action réservée aux administrateurs',
  wrong_current_password: 'Mot de passe actuel incorrect',
  last_admin: 'Il doit rester au moins un administrateur',
  cannot_delete_self: 'Vous ne pouvez pas supprimer votre propre compte',
  unauthenticated: 'Session expirée, reconnectez-vous',
};

export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    const label = GAME_ERROR_LABELS[err.code];
    if (label) return err.message && err.message !== err.code && err.source === 'game_api' ? `${label} (${err.message})` : label;
    return err.message || err.code;
  }
  return err instanceof Error ? err.message : String(err);
}
