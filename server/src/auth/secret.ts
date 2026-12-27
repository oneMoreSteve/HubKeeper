import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const SECRET_FILE = 'session-secret.txt';

/** Without SESSION_SECRET, the key signing the cookies is made once and kept, so a restart signs nobody out. */
export async function keptSecret(dir: string): Promise<string> {
  const file = path.join(dir, SECRET_FILE);
  const saved = (await readFile(file, 'utf8').catch(() => '')).trim();
  if (saved.length >= 32) return saved;
  const secret = randomBytes(32).toString('hex');
  await mkdir(dir, { recursive: true });
  await writeFile(file, `${secret}\n`, { mode: 0o600 });
  return secret;
}
