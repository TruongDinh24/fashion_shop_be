/**
 * Programmatic migration runner.
 * Usage: `npm run db:migrate` (applies every SQL file in src/db/migrations).
 */
import 'dotenv/config';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadConfig } from '../config/env.js';
import { DB_PATHS, EXIT_CODES } from '../constants/app.constants.js';
import { LOG_MESSAGES } from '../constants/error-messages.constants.js';
import { createBootstrapLogger, createLogger } from '../lib/logger.js';
import { createDatabase } from './client.js';
import { createPool } from './pool.js';

async function runMigrations(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const pool = createPool(config.db, logger);

  try {
    logger.info({ folder: DB_PATHS.MIGRATIONS }, LOG_MESSAGES.MIGRATIONS_STARTED);
    await migrate(createDatabase(pool), { migrationsFolder: DB_PATHS.MIGRATIONS });
    logger.info(LOG_MESSAGES.MIGRATIONS_COMPLETE);
  } finally {
    await pool.end();
  }
}

try {
  await runMigrations();
  process.exitCode = EXIT_CODES.SUCCESS;
} catch (error) {
  createBootstrapLogger().fatal({ err: error }, LOG_MESSAGES.MIGRATIONS_FAILED);
  process.exitCode = EXIT_CODES.FAILURE;
}
