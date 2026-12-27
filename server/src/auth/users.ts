import { randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Comptes du portail. Deux rôles :
 * - admin  : tout (sauvegardes, réglages, console, Docker, actions usine, gestion des comptes) ;
 * - viewer : consultation seule (tableau de bord, usine, listes) — pour suivre la partie à deux.
 * Mots de passe hachés en scrypt, fichier JSON dans STATE_DIR (droits 600).
 */
export type Role = 'admin' | 'viewer';
export const ROLES: readonly Role[] = ['admin', 'viewer'];

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
  /** Mot de passe jugé faible (constaté à la connexion ou au changement) : à remplacer. */
  weakPassword: boolean;
  /** Joueur en jeu lié à ce compte (distances et guidage sur la carte), ou null. */
  playerName: string | null;
}
interface StoredUser extends Omit<PublicUser, 'weakPassword' | 'playerName'> {
  passwordHash: string;
  weakPassword?: boolean;
  playerName?: string | null;
  /** Préférences d'affichage (clés connues du frontend) ; sans effet sur la partie. */
  prefs?: UserPrefs;
}
export type PrefValue = string | number | boolean | string[];
export type UserPrefs = Record<string, PrefValue>;
const MAX_PREFS = 60;

export class UserError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly httpStatus = 400,
  ) {
    super(message);
    this.name = 'UserError';
  }
}

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,31}$/;
export const MIN_PASSWORD = 8;
const SCRYPT_N = 16384;
const KEYLEN = 32;

function scryptAsync(password: string, salt: Buffer, n: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, KEYLEN, { N: n, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, SCRYPT_N);
  return `scrypt$${SCRYPT_N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]);
  const salt = Buffer.from(parts[2]!, 'base64');
  const expected = Buffer.from(parts[3]!, 'base64');
  const actual = await scryptAsync(password, salt, n);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Haché fictif pour garder un temps de réponse constant quand l'identifiant n'existe pas. */
let dummyHash: Promise<string> | null = null;

function normalizeUsername(u: string): string {
  return u.trim().toLowerCase();
}

function checkDisplayName(name: string): string {
  const n = name.trim();
  if (n.length < 1 || n.length > 40) throw new UserError('bad_display_name', 'Le nom affiché doit faire de 1 à 40 caractères');
  return n;
}

const COMMON = new Set([
  'password', 'motdepasse', 'azerty', 'azertyuiop', 'qwerty', 'qwertyuiop', 'admin', 'administrateur', 'satisfactory',
  'test', 'letmein', 'welcome', 'bienvenue', 'soleil', 'changeme', 'secret', 'ficsit', 'factory',
]);

/**
 * Mot de passe faible : trop court (< 12), une seule classe de caractères et < 16, suite ou
 * répétition triviale, mot courant suivi de chiffres (« test1234 »), ou égal à l'identifiant.
 * Sert seulement à avertir ; la politique d'acceptation reste MIN_PASSWORD.
 */
export function isWeakPassword(pw: string, username = ''): boolean {
  const p = pw.toLowerCase();
  if (pw.length < 12) return true;
  if (username && p.includes(username.toLowerCase())) return true;
  if (/^(.)\1+$/.test(pw) || /^(0123456789|1234567890|abcdefghijkl)/.test(p)) return true;
  const base = p.replace(/[\d\W_]+$/, '');
  if (COMMON.has(base) || COMMON.has(p)) return true;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return classes <= 1 && pw.length < 16;
}

function checkPassword(pw: string): void {
  if (pw.length < MIN_PASSWORD) throw new UserError('weak_password', `Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères`);
  if (pw.length > 256) throw new UserError('weak_password', 'Mot de passe trop long');
}

export class UserStore {
  private users: StoredUser[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        this.users = [];
        return;
      }
      throw err;
    }
    try {
      const parsed = JSON.parse(raw) as { users?: StoredUser[] };
      this.users = Array.isArray(parsed.users) ? parsed.users : [];
    } catch {
      throw new Error(`Fichier de comptes illisible : ${this.file}. Corrigez-le ou supprimez-le (le compte admin sera recréé depuis ADMIN_PASSWORD).`);
    }
  }

  /** Écritures l'une après l'autre : deux appareils peuvent enregistrer au même instant. */
  private save(): Promise<void> {
    const next = this.writing.catch(() => {}).then(() => this.write());
    this.writing = next;
    return next;
  }

  private async write(): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify({ version: 1, users: this.users }, null, 2), { mode: 0o600 });
    await rename(tmp, this.file);
  }

  static toPublic(u: StoredUser): PublicUser {
    return { id: u.id, username: u.username, displayName: u.displayName, role: u.role, createdAt: u.createdAt, updatedAt: u.updatedAt, weakPassword: Boolean(u.weakPassword), playerName: u.playerName ?? null };
  }

  count(): number {
    return this.users.length;
  }

  adminCount(): number {
    return this.users.filter((u) => u.role === 'admin').length;
  }

  list(): PublicUser[] {
    return [...this.users]
      .sort((a, b) => (a.role === b.role ? a.displayName.localeCompare(b.displayName) : a.role === 'admin' ? -1 : 1))
      .map(UserStore.toPublic);
  }

  get(id: string): PublicUser | null {
    const u = this.users.find((x) => x.id === id);
    return u ? UserStore.toPublic(u) : null;
  }

  findByUsername(username: string): PublicUser | null {
    const n = normalizeUsername(username);
    const u = this.users.find((x) => x.username === n);
    return u ? UserStore.toPublic(u) : null;
  }

  async create(input: { username: string; displayName?: string; role: Role; password: string }, opts: { skipPasswordPolicy?: boolean } = {}): Promise<PublicUser> {
    const username = normalizeUsername(input.username);
    if (!USERNAME_RE.test(username)) {
      throw new UserError('bad_username', 'Identifiant invalide : 2 à 32 caractères, lettres minuscules, chiffres, point, tiret ou souligné');
    }
    if (this.users.some((u) => u.username === username)) throw new UserError('username_taken', `L’identifiant « ${username} » existe déjà`, 409);
    if (!ROLES.includes(input.role)) throw new UserError('bad_role', 'Rôle inconnu');
    if (!opts.skipPasswordPolicy) checkPassword(input.password);
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: randomUUID(),
      username,
      displayName: checkDisplayName(input.displayName ?? username),
      role: input.role,
      passwordHash: await hashPassword(input.password),
      weakPassword: isWeakPassword(input.password, input.username),
      createdAt: now,
      updatedAt: now,
    };
    this.users.push(user);
    await this.save();
    return UserStore.toPublic(user);
  }

  async update(id: string, patch: { displayName?: string; role?: Role; password?: string; playerName?: string | null }, opts: { skipPasswordPolicy?: boolean } = {}): Promise<PublicUser> {
    const u = this.users.find((x) => x.id === id);
    if (!u) throw new UserError('user_not_found', 'Compte introuvable', 404);
    if (patch.role !== undefined) {
      if (!ROLES.includes(patch.role)) throw new UserError('bad_role', 'Rôle inconnu');
      if (u.role === 'admin' && patch.role !== 'admin' && this.adminCount() <= 1) {
        throw new UserError('last_admin', 'Impossible : il doit rester au moins un administrateur', 409);
      }
    }
    const displayName = patch.displayName !== undefined ? checkDisplayName(patch.displayName) : u.displayName;
    if (patch.password !== undefined && !opts.skipPasswordPolicy) checkPassword(patch.password);
    if (patch.playerName !== undefined) u.playerName = patch.playerName ? patch.playerName.trim() : null;
    if (patch.password !== undefined) {
      u.passwordHash = await hashPassword(patch.password);
      u.weakPassword = isWeakPassword(patch.password, u.username);
    }
    u.displayName = displayName;
    if (patch.role !== undefined) u.role = patch.role;
    u.updatedAt = new Date().toISOString();
    await this.save();
    return UserStore.toPublic(u);
  }

  prefs(id: string): UserPrefs {
    return this.users.find((x) => x.id === id)?.prefs ?? {};
  }

  /** Modifie seulement les clés envoyées ; `null` efface une clé (retour à la valeur d'origine). */
  async patchPrefs(id: string, patch: Record<string, PrefValue | null>): Promise<UserPrefs> {
    const u = this.users.find((x) => x.id === id);
    if (!u) throw new UserError('user_not_found', 'Compte introuvable', 404);
    const next = Object.fromEntries(Object.entries({ ...u.prefs, ...patch }).filter((e): e is [string, PrefValue] => e[1] !== null));
    if (Object.keys(next).length > MAX_PREFS) throw new UserError('too_many_prefs', 'Trop de préférences enregistrées');
    u.prefs = next;
    await this.save();
    return next;
  }

  async remove(id: string): Promise<void> {
    const u = this.users.find((x) => x.id === id);
    if (!u) throw new UserError('user_not_found', 'Compte introuvable', 404);
    if (u.role === 'admin' && this.adminCount() <= 1) throw new UserError('last_admin', 'Impossible : il doit rester au moins un administrateur', 409);
    this.users = this.users.filter((x) => x.id !== id);
    await this.save();
  }

  async authenticate(username: string, password: string): Promise<PublicUser | null> {
    const u = this.users.find((x) => x.username === normalizeUsername(username));
    if (!u) {
      dummyHash ??= hashPassword('mot-de-passe-factice');
      await verifyPassword(password, await dummyHash);
      return null;
    }
    if (!(await verifyPassword(password, u.passwordHash))) return null;
    // Seul moment où le mot de passe en clair est connu (comptes existants) : on note s'il est faible.
    const weak = isWeakPassword(password, u.username);
    if (Boolean(u.weakPassword) !== weak) {
      u.weakPassword = weak;
      await this.save();
    }
    return UserStore.toPublic(u);
  }

  async checkPassword(id: string, password: string): Promise<boolean> {
    const u = this.users.find((x) => x.id === id);
    return u ? verifyPassword(password, u.passwordHash) : false;
  }

  /**
   * Premier démarrage : crée le compte administrateur depuis ADMIN_USERNAME / ADMIN_PASSWORD.
   * Avec reset=true, réinitialise son mot de passe (récupération d'accès).
   */
  async bootstrap(admin: { username: string; displayName: string; password?: string; reset?: boolean }): Promise<'created' | 'reset' | 'unchanged'> {
    if (this.count() === 0) {
      if (!admin.password) throw new Error('Aucun compte n’existe encore : définissez ADMIN_PASSWORD pour créer le compte administrateur.');
      await this.create({ username: admin.username, displayName: admin.displayName, role: 'admin', password: admin.password }, { skipPasswordPolicy: true });
      return 'created';
    }
    if (admin.reset && admin.password) {
      const existing = this.findByUsername(admin.username);
      if (existing) await this.update(existing.id, { password: admin.password, role: 'admin' }, { skipPasswordPolicy: true });
      else await this.create({ username: admin.username, displayName: admin.displayName, role: 'admin', password: admin.password }, { skipPasswordPolicy: true });
      return 'reset';
    }
    return 'unchanged';
  }
}
