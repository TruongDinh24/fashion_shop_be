/**
 * Process entrypoint: load config, verify dependencies, start listening and
 * wire graceful shutdown. All wiring lives here; createApp() stays pure.
 */
import 'dotenv/config';
import { createServer, type Server } from 'node:http';
import type { Pool } from 'pg';
import { createApp } from './app.js';
import { loadConfig, type AppConfig } from './config/env.js';
import { EXIT_CODES } from './constants/app.constants.js';
import { LOG_MESSAGES } from './constants/error-messages.constants.js';
import { pingDatabase } from './db/health.js';
import { createPool } from './db/pool.js';
import { createBootstrapLogger, createLogger, type AppLogger } from './lib/logger.js';
import { createShutdown, registerProcessHandlers } from './lib/shutdown.js';

function listen(server: Server, config: AppConfig): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.server.port, config.server.host, () => {
      server.off('error', reject);
      resolve();
    });
  });
}

async function verifyDatabase(pool: Pool, config: AppConfig, logger: AppLogger): Promise<boolean> {
  if (!config.db.verifyOnBoot) {
    return true;
  }
  const isReachable = await pingDatabase(pool, {
    timeoutMs: config.db.connectionTimeoutMs,
    logger,
  });
  if (isReachable) {
    logger.info(LOG_MESSAGES.DB_REACHABLE);
  } else {
    logger.fatal(LOG_MESSAGES.DB_UNREACHABLE);
  }
  return isReachable;
}

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const pool = createPool(config.db, logger);

  if (!(await verifyDatabase(pool, config, logger))) {
    await pool.end();
    process.exit(EXIT_CODES.FAILURE);
  }

  const server = createServer(createApp({ config, logger, pool }));
  const shutdown = createShutdown({
    server,
    pool,
    logger,
    timeoutMs: config.server.shutdownTimeoutMs,
  });
  registerProcessHandlers(shutdown, logger);

  await listen(server, config);
  logger.info(
    { port: config.server.port, host: config.server.host },
    LOG_MESSAGES.SERVER_LISTENING,
  );
}

try {
  await bootstrap();
} catch (error) {
  createBootstrapLogger().fatal({ err: error }, LOG_MESSAGES.BOOT_FAILED);
  process.exit(EXIT_CODES.FAILURE);
}
