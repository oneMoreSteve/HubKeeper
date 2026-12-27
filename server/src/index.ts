import { buildApp } from './app.js';
import { loadConfig } from './config.js';

async function main() {
  const config = loadConfig();
  const app = await buildApp(config);
  if (!config.SESSION_SECRET) {
    app.log.warn('SESSION_SECRET missing: sessions will be invalidated at every restart');
  }
  await app.listen({ port: config.PORT, host: config.HOST });
  app.log.info(`HubKeeper → game server https://${config.SF_HOST}:${config.SF_PORT}`);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutdown');
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
