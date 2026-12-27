import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { UserError } from './users.js';

export const INVITE_DAYS = 7;
const MAX_PENDING = 50;

export interface Invite {
  id: string;
  /** First name typed by the administrator, offered to the guest. */
  name: string;
  /** In-game player to link to the account, when known. */
  playerName: string | null;
  createdAt: string;
  expiresAt: string;
}
interface StoredInvite extends Invite {
  h: string;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const toPublic = ({ h: _h, ...i }: StoredInvite): Invite => i;

/**
 * Personal invitations: single use, valid for a week, viewer accounts only. Only a fingerprint of the link
 * is stored, so the link is shown once and a copied file gives no access.
 */
export class InviteStore {
  private invites: StoredInvite[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
  ) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as { invites?: StoredInvite[] };
      this.invites = (raw.invites ?? []).filter((i) => i?.h && i.id && i.expiresAt);
    } catch {
      /* no invitation yet */
    }
  }

  private prune(): void {
    this.invites = this.invites.filter((i) => Date.parse(i.expiresAt) > this.now());
  }

  list(): Invite[] {
    this.prune();
    return this.invites.map(toPublic);
  }

  async create(name: string, playerName: string | null = null): Promise<{ invite: Invite; token: string }> {
    this.prune();
    if (this.invites.length >= MAX_PENDING) throw new UserError('too_many_invites', 'Too many pending invitations: cancel some first', 409);
    const token = randomBytes(24).toString('base64url');
    const t = this.now();
    const invite: StoredInvite = {
      id: randomUUID(),
      h: hash(token),
      name,
      playerName,
      createdAt: new Date(t).toISOString(),
      expiresAt: new Date(t + INVITE_DAYS * 86_400_000).toISOString(),
    };
    this.invites.push(invite);
    await this.save();
    return { invite: toPublic(invite), token };
  }

  find(token: string): Invite | null {
    this.prune();
    const h = hash(token);
    const i = this.invites.find((x) => x.h === h);
    return i ? toPublic(i) : null;
  }

  /** Uses the invitation. It is set aside before `run`, so two people can never share it, and restored if `run` fails. */
  async use<T>(token: string, run: (invite: Invite) => Promise<T>): Promise<T> {
    this.prune();
    const h = hash(token);
    const found = this.invites.find((x) => x.h === h);
    if (!found) throw new UserError('invite_invalid', 'This invitation is no longer valid. Ask for a new one.', 404);
    this.invites = this.invites.filter((x) => x !== found);
    try {
      const out = await run(toPublic(found));
      await this.save();
      return out;
    } catch (err) {
      this.invites.push(found);
      throw err;
    }
  }

  async cancel(id: string): Promise<boolean> {
    const before = this.invites.length;
    this.invites = this.invites.filter((i) => i.id !== id);
    if (this.invites.length === before) return false;
    await this.save();
    return true;
  }

  private save(): Promise<void> {
    const next = this.writing.catch(() => {}).then(async () => {
      await mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, JSON.stringify({ version: 1, invites: this.invites }), { mode: 0o600 });
      await rename(tmp, this.file);
    });
    this.writing = next;
    return next;
  }
}
