import { buildApp } from './app.js';
import { loadConfig } from './config.js';

async function main() {
  const config = loadConfig();
  const app = await buildApp(config);
  if (!config.SESSION_SECRET) {
    app.log.warn('SESSION_SECRET absent : les sessions seront invalidées à chaque redémarrage');
  }
  await app.listen({ port: config.PORT, host: config.HOST });
  app.log.info(`Satisfactory Admin → serveur de jeu https://${config.SF_HOST}:${config.SF_PORT}`);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Arrêt');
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
