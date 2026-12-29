import 'dotenv/config';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase, pingDatabase } from './config/database.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';

const env = loadEnv();
const logger = createLogger();
const app = createApp();
const server = app.listen(env.PORT, () => { logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Partnership CRM backend listening'); });

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Shutting down');
  server.close(async () => {
    try { await disconnectDatabase(); } finally { process.exit(0); }
  });
  setTimeout(() => { logger.warn('Forcing shutdown'); process.exit(1); }, 10_000).unref();
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => { logger.error({ reason }, 'Unhandled rejection'); });
process.on('uncaughtException', (error) => { logger.error({ error }, 'Uncaught exception'); void shutdown('uncaughtException'); });

if (process.env.NODE_ENV !== 'test') {
  connectDatabase()
    .then(async () => { logger.info({ connected: await pingDatabase() }, 'Database connection ready'); })
    .catch((error: unknown) => { logger.warn({ reason: error instanceof Error ? error.message : 'unknown' }, 'Database unavailable at startup; readiness will report degraded'); });
}
