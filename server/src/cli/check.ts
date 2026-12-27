/**
 * Tells install.sh whether the game server answers and accepts the token (SF_HOST, SF_PORT, SF_API_TOKEN).
 * Exit code: 0 all good, 3 no answer, 4 token refused, 5 other error.
 */
import { SatisfactoryClient } from '../sfapi/client.js';
import { SatisfactoryApiError, SatisfactoryUnreachableError } from '../sfapi/errors.js';
import { createGameDispatcher } from '../sfapi/tls.js';

const client = new SatisfactoryClient({
  host: process.env.SF_HOST ?? '',
  port: Number(process.env.SF_PORT ?? 7777),
  token: process.env.SF_API_TOKEN,
  dispatcher: createGameDispatcher(),
});
try {
  await client.healthCheck(8_000);
  if (process.env.SF_API_TOKEN) {
    const state = await client.queryServerState(8_000);
    process.stdout.write(state.activeSessionName);
  }
  process.exit(0);
} catch (err) {
  if (err instanceof SatisfactoryUnreachableError) process.exit(3);
  process.exit(err instanceof SatisfactoryApiError ? 4 : 5);
}
