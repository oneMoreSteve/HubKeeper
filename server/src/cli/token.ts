/**
 * Génère un token applicatif sans passer par le jeu :
 *   PasswordLogin (mot de passe admin, saisi au clavier) → RunCommand server.GenerateAPIToken
 * Usage : SF_HOST=192.168.1.10 npm run token
 */
import { stdin, stdout } from 'node:process';
import * as readline from 'node:readline';
import { SatisfactoryClient } from '../sfapi/client.js';
import { SatisfactoryApiError, SatisfactoryUnreachableError } from '../sfapi/errors.js';
import { createGameDispatcher } from '../sfapi/tls.js';

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: stdin, output: stdout, terminal: true });
    if (hidden) {
      const anyRl = rl as unknown as { _writeToOutput: (s: string) => void };
      const original = anyRl._writeToOutput.bind(rl);
      anyRl._writeToOutput = (s: string) => {
        if (s.includes(question)) original(question);
        else if (s === '\r\n' || s === '\n') original(s);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      stdout.write('\n');
      resolve(answer);
    });
  });
}

/** `--stdin` : mot de passe lu sur l'entrée standard et seul le token est affiché (utilisé par install.sh). */
const piped = process.argv.includes('--stdin');
async function readStdin(): Promise<string> {
  let s = '';
  for await (const chunk of stdin) s += String(chunk);
  return s.replace(/\r?\n$/, '');
}

async function main() {
  const host = process.env.SF_HOST ?? (await ask('Satisfactory server IP address: '));
  const port = Number(process.env.SF_PORT ?? 7777);
  const password = piped ? await readStdin() : await ask('Server administrator password: ', true);

  const client = new SatisfactoryClient({ host, port, dispatcher: createGameDispatcher() });
  const adminToken = await client.passwordLogin(password, 'Administrator');
  const admin = new SatisfactoryClient({ host, port, token: adminToken, dispatcher: createGameDispatcher() });
  const result = await admin.runCommand('server.GenerateAPIToken');
  const match = result.commandResult.match(/[A-Za-z0-9+/=_-]{20,}\.[0-9A-Fa-f]{16,}/);
  if (!match) {
    console.error('Unexpected output from server.GenerateAPIToken:\n' + result.commandResult);
    process.exit(2);
  }
  if (piped) return void stdout.write(match[0]);
  console.log('\nApplication token (put it in SF_API_TOKEN, do not share it):\n');
  console.log(match[0]);
}

main().catch((err) => {
  if (err instanceof SatisfactoryApiError) console.error(`API error ${err.errorCode}: ${err.message}`);
  else if (err instanceof SatisfactoryUnreachableError) console.error(err.message);
  else console.error(err);
  process.exit(1);
});
