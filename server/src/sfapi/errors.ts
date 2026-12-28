/** Erreur renvoyée par l'API du jeu (`errorCode` / `errorMessage`). */
export class SatisfactoryApiError extends Error {
  readonly errorCode: string;
  readonly httpStatus: number;
  readonly errorData: unknown;

  constructor(errorCode: string, message: string | undefined, httpStatus: number, errorData?: unknown) {
    super(message ?? errorCode);
    this.name = 'SatisfactoryApiError';
    this.errorCode = errorCode;
    this.httpStatus = httpStatus;
    this.errorData = errorData;
  }
}

/** Le jeu refuse SF_API_TOKEN : mal copié, expiré ou révoqué. */
export function isTokenRefused(err: unknown): boolean {
  return err instanceof SatisfactoryApiError && (err.errorCode === 'invalid_token' || err.errorCode === 'unauthorized');
}

/** Le serveur du jeu ne répond pas (hors ligne, en chargement, TLS refusé, timeout). */
export class SatisfactoryUnreachableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SatisfactoryUnreachableError';
  }
}

/** La réponse du jeu n'a pas la forme attendue. */
export class SatisfactoryResponseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SatisfactoryResponseError';
  }
}
