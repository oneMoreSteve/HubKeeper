import { randomInt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** No 0/O or 1/I/L: the code is read on one screen and typed on another. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const SETUP_FILE = 'setup-code.txt';

export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * First start without any account: whoever creates the administrator must hold a code that only the person
 * who installed HubKeeper can read (container logs, or a file in STATE_DIR). Kept across restarts, removed once used.
 */
export class SetupCode {
  private code: string | null = null;

  constructor(private readonly dir: string) {}

  private get file() {
    return path.join(this.dir, SETUP_FILE);
  }

  get active(): boolean {
    return this.code !== null;
  }

  async open(): Promise<string> {
    const saved = await readFile(this.file, 'utf8').then(normalizeCode, () => '');
    if (saved.length === 8) this.code = saved;
    else {
      this.code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
      await mkdir(this.dir, { recursive: true });
      await writeFile(this.file, `${this.pretty()}\n`, { mode: 0o600 });
    }
    return this.pretty();
  }

  private pretty(): string {
    return `${this.code!.slice(0, 4)}-${this.code!.slice(4)}`;
  }

  matches(input: string): boolean {
    const given = Buffer.from(normalizeCode(input));
    const expected = Buffer.from(this.code ?? '');
    return expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);
  }

  async close(): Promise<void> {
    this.code = null;
    await rm(this.file, { force: true });
  }
}
