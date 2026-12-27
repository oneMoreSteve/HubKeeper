import { Response as UndiciResponse } from 'undici';
import type { FetchLike } from '../src/sfapi/client.js';

export interface RecordedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  rawBody: unknown;
}

export interface MockResponseSpec {
  status?: number;
  json?: unknown;
  text?: string;
  headers?: Record<string, string>;
  /** Simule une erreur réseau (serveur hors ligne, timeout). */
  throws?: Error;
}

/** fetch simulé : file de réponses et journal des appels reçus. */
export function mockFetch(specs: MockResponseSpec[]) {
  const calls: RecordedCall[] = [];
  const queue = [...specs];
  const fetchImpl: FetchLike = async (url, init) => {
    const spec = queue.shift();
    if (!spec) throw new Error('mockFetch : plus de réponse prévue');
    const headers: Record<string, string> = {};
    const h = init?.headers as Record<string, string> | undefined;
    if (h) for (const [k, v] of Object.entries(h)) headers[k.toLowerCase()] = String(v);
    let body: unknown = init?.body;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url, method: init?.method ?? 'GET', headers, body, rawBody: init?.body });
    if (spec.throws) throw spec.throws;
    const status = spec.status ?? 200;
    const respHeaders: Record<string, string> = { ...(spec.headers ?? {}) };
    let payload: string | null = null;
    if (spec.json !== undefined) {
      payload = JSON.stringify(spec.json);
      respHeaders['content-type'] ??= 'application/json; charset=utf-8';
    } else if (spec.text !== undefined) {
      payload = spec.text;
    }
    return new UndiciResponse(status === 204 ? null : payload, { status, headers: respHeaders });
  };
  return { fetchImpl, calls };
}
