/** Prints the first-start code, or nothing once the administrator account exists. Used by install.sh. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { SETUP_FILE } from '../auth/setup.js';

const code = await readFile(path.join(process.env.STATE_DIR ?? 'data', SETUP_FILE), 'utf8').catch(() => '');
process.stdout.write(code);
