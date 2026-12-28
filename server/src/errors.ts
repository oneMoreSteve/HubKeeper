import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { UserError } from './auth/users.js';
import { isTokenRefused, SatisfactoryApiError, SatisfactoryResponseError, SatisfactoryUnreachableError } from './sfapi/errors.js';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    httpStatus: number;
    source: 'game_api' | 'backend' | 'docker';
    details?: unknown;
  };
}

export function errorBody(code: string, message: string, httpStatus: number, source: ApiErrorBody['error']['source'], details?: unknown): ApiErrorBody {
  return { error: { code, message, httpStatus, source, ...(details !== undefined ? { details } : {}) } };
}

export function errorHandler(err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply): void {
  if (err instanceof UserError) {
    void reply.code(err.httpStatus).send(errorBody(err.code, err.message, err.httpStatus, 'backend'));
    return;
  }
  if (err instanceof SatisfactoryApiError) {
    // Un 401 du jeu n'est pas une session HubKeeper expirée : l'interface renverrait à l'écran de connexion.
    const status = err.httpStatus === 401 ? 502 : err.httpStatus >= 400 ? err.httpStatus : 400;
    void reply.code(status).send(errorBody(isTokenRefused(err) ? 'game_token_refused' : err.errorCode, err.message, status, 'game_api', err.errorData));
    return;
  }
  if (err instanceof SatisfactoryUnreachableError) {
    void reply.code(503).send(errorBody('server_unreachable', err.message, 503, 'game_api'));
    return;
  }
  if (err instanceof SatisfactoryResponseError) {
    void reply.code(502).send(errorBody('bad_game_response', err.message, 502, 'game_api'));
    return;
  }
  const fe = err as FastifyError;
  if (fe.validation) {
    void reply.code(400).send(errorBody('bad_request', fe.message, 400, 'backend', fe.validation));
    return;
  }
  if (fe.code === 'FST_REQ_FILE_TOO_LARGE') {
    void reply.code(413).send(errorBody('file_too_large', 'File too large', 413, 'backend'));
    return;
  }
  if (fe.code === 'FST_ERR_RATE_LIMIT' || fe.statusCode === 429) {
    void reply.code(429).send(errorBody('too_many_requests', 'Too many attempts, try again in a minute', 429, 'backend'));
    return;
  }
  const status = typeof fe.statusCode === 'number' && fe.statusCode >= 400 ? fe.statusCode : 500;
  if (status >= 500) req.log.error({ err }, 'Internal error');
  void reply.code(status).send(errorBody(fe.code ?? 'internal_error', status >= 500 ? 'Internal backend error' : err.message, status, 'backend'));
}
