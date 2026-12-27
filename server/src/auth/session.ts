import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface SessionStoreOptions {
  /** Durée par défaut d'une session (sans « rester connecté »). */
  ttlMs: number;
  now?: () => number;
  /** Fichier de persistance : les sessions survivent aux redémarrages du conteneur. */
  file?: string;
}

interface Session {
  userId: string;
  exp: number;
  persistent: boolean;
}

const hash = (id: string) => createHash('sha256').update(id).digest('hex');

/**
 * Sessions : l'identifiant voyage dans un cookie signé httpOnly. Sur disque, seul son empreinte
 * SHA-256 est gardée (un fichier copié ne permet pas de se connecter), avec l'échéance.
 */
export class SessionStore {
  private readonly sessions = new Map<string, Session>();
  private readonly ttlMs: number;
  private readonly now: () => number;
  private saveTimer: NodeJS.Timeout | null = null;
  /** Écritures sérialisées : deux sauvegardes ne se chevauchent jamais. */
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly opts: SessionStoreOptions) {
    this.ttlMs = opts.ttlMs;
    this.now = opts.now ?? Date.now;
  }

  async load(): Promise<void> {
    if (!this.opts.file) return;
    try {
      const raw = JSON.parse(await readFile(this.opts.file, 'utf8')) as { sessions?: ({ h: string } & Session)[] };
      const t = this.now();
      for (const s of raw.sessions ?? []) if (s.h && s.userId && s.exp > t) this.sessions.set(s.h, { userId: s.userId, exp: s.exp, persistent: Boolean(s.persistent) });
    } catch {
      /* premier démarrage ou fichier illisible : aucune session */
    }
  }

  create(userId: string, opts: { ttlMs?: number; persistent?: boolean } = {}): string {
    this.prune();
    const id = randomBytes(32).toString('base64url');
    this.sessions.set(hash(id), { userId, exp: this.now() + (opts.ttlMs ?? this.ttlMs), persistent: Boolean(opts.persistent) });
    this.scheduleSave();
    return id;
  }

  userIdOf(id: string | undefined): string | null {
    if (!id) return null;
    const h = hash(id);
    const s = this.sessions.get(h);
    if (!s) return null;
    if (s.exp <= this.now()) {
      this.sessions.delete(h);
      this.scheduleSave();
      return null;
    }
    return s.userId;
  }

  isValid(id: string | undefined): boolean {
    return this.userIdOf(id) !== null;
  }

  destroy(id: string | undefined): void {
    if (id && this.sessions.delete(hash(id))) this.scheduleSave();
  }

  /** Déconnecte toutes les sessions d'un compte (sauf éventuellement la session courante). */
  destroyUser(userId: string, exceptSessionId?: string): void {
    const keep = exceptSessionId ? hash(exceptSessionId) : null;
    for (const [h, s] of this.sessions) if (s.userId === userId && h !== keep) this.sessions.delete(h);
    this.scheduleSave();
  }

  count(): number {
    this.prune();
    return this.sessions.size;
  }

  private prune(): void {
    const t = this.now();
    for (const [h, s] of this.sessions) if (s.exp <= t) this.sessions.delete(h);
  }

  private scheduleSave(): void {
    if (!this.opts.file || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flush().catch(() => {
        /* disque indisponible : on réessaiera à la prochaine modification */
      });
    }, 300);
    this.saveTimer.unref?.();
  }

  flush(): Promise<void> {
    if (!this.opts.file) return Promise.resolve();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const file = this.opts.file;
    const next = this.writing.then(async () => {
      this.prune();
      await mkdir(path.dirname(file), { recursive: true });
      const data = { version: 1, sessions: [...this.sessions].map(([h, s]) => ({ h, ...s })) };
      const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
      await writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
      await rename(tmp, file);
    });
    // La chaîne continue même si une écriture échoue ; l'appelant reçoit l'erreur.
    this.writing = next.catch(() => {});
    return next;
  }
}
