import type { TLSSocket } from 'node:tls';
import { Agent, buildConnector, type Dispatcher } from 'undici';

export interface GameDispatcherOptions {
  /** Empreinte SHA-256 attendue du certificat (hex, avec ou sans « : »). Facultatif. */
  fingerprintSha256?: string;
  connectTimeoutMs?: number;
  headersTimeoutMs?: number;
  bodyTimeoutMs?: number;
}

export function normalizeFingerprint(fp: string): string {
  return fp.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
}

/**
 * Dispatcher HTTP dédié au serveur du jeu : il accepte le certificat auto-signé
 * **uniquement** pour les connexions passant par lui (le client API ne contacte
 * que SF_HOST), sans toucher à `NODE_TLS_REJECT_UNAUTHORIZED`. Si une empreinte
 * est fournie, la connexion est refusée dès que le certificat ne correspond pas.
 */
export function createGameDispatcher(opts: GameDispatcherOptions = {}): Dispatcher {
  const expected = opts.fingerprintSha256 ? normalizeFingerprint(opts.fingerprintSha256) : null;
  const base = buildConnector({
    rejectUnauthorized: false,
    timeout: opts.connectTimeoutMs ?? 10_000,
  });

  const connect: buildConnector.connector = (options, callback) => {
    base(options, (err, socket) => {
      if (err || !socket) {
        callback(err ?? new Error('Connexion impossible'), null);
        return;
      }
      if (expected && 'getPeerCertificate' in socket) {
        const cert = (socket as TLSSocket).getPeerCertificate();
        const actual = cert?.fingerprint256 ? normalizeFingerprint(cert.fingerprint256) : '';
        if (actual !== expected) {
          socket.destroy();
          callback(
            new Error(
              `Certificat du serveur Satisfactory inattendu (empreinte ${actual || 'inconnue'}, attendue ${expected})`,
            ),
            null,
          );
          return;
        }
      }
      callback(null, socket);
    });
  };

  return new Agent({
    connect,
    headersTimeout: opts.headersTimeoutMs ?? 30_000,
    bodyTimeout: opts.bodyTimeoutMs ?? 0,
  });
}
