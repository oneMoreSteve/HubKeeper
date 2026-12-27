import { fetch as undiciFetch } from 'undici';
import { SatisfactoryApiError, SatisfactoryUnreachableError } from '../sfapi/errors.js';

type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  status: number;
  text(): Promise<string>;
}>;

/**
 * Accès à FRM par son propre serveur web (uWS, port 8080 par défaut) plutôt que par le port
 * de l'API du jeu. Utile quand le gestionnaire « frm » du port 7777 ne s'enregistre pas
 * (FRM 1.5.6 sur serveur Linux). Lecture : GET /<endpoint> ; écriture : POST JSON avec
 * l'en-tête X-FRM-Authorization.
 */
export class FrmHttpClient {
  private readonly base: string;
  private readonly fetchImpl: FetchLike;

  constructor(
    baseUrl: string,
    opts: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
  ) {
    this.base = baseUrl.replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl ?? (undiciFetch as unknown as FetchLike);
    this.timeoutMs = opts.timeoutMs ?? 20_000;
  }

  private readonly timeoutMs: number;

  async frm(endpoint: string, data?: Record<string, unknown>, token?: string): Promise<unknown> {
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(endpoint)) throw new SatisfactoryApiError('bad_endpoint', `Endpoint FRM invalide : ${endpoint}`, 400);
    const url = `${this.base}/${endpoint}`;
    let res;
    try {
      res = await this.fetchImpl(url, {
        method: data ? 'POST' : 'GET',
        headers: { Accept: 'application/json', ...(data ? { 'Content-Type': 'application/json' } : {}), ...(token ? { 'X-FRM-Authorization': token } : {}) },
        ...(data ? { body: JSON.stringify(data) } : {}),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (cause) {
      throw new SatisfactoryUnreachableError(`Serveur web FRM injoignable (${this.base}) : ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    }
    const text = await res.text();
    let body: unknown = undefined;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      throw new SatisfactoryApiError('bad_response', `Réponse non JSON du serveur web FRM (HTTP ${res.status})`, 502);
    }
    if (res.status === 404) throw new SatisfactoryApiError('endpoint_not_found', `Endpoint FRM introuvable : ${endpoint}`, 404);
    if (res.status === 401 || res.status === 403) throw new SatisfactoryApiError('frm_unauthorized', 'Jeton FRM refusé (FRM_TOKEN)', res.status);
    if (res.status >= 400) {
      const b = body as { errorCode?: string; errorMessage?: string; error?: string } | undefined;
      throw new SatisfactoryApiError(b?.errorCode ?? `http_${res.status}`, b?.errorMessage ?? b?.error ?? `HTTP ${res.status}`, res.status);
    }
    return body;
  }
}
