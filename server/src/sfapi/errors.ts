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
