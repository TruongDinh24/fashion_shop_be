/**
 * Loads sample sport-fashion catalog data (idempotent).
 * Usage: `npm run db:seed` (run `npm run db:migrate` first). Refuses to run in production.
 */
import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { EXIT_CODES } from '../constants/app.constants.js';
import { LOG_MESSAGES } from '../constants/error-messages.constants.js';
import { createBootstrapLogger, createLogger } from '../lib/logger.js';
import { createDatabase } from './client.js';
import { createPool } from './pool.js';
import { seedCatalog } from './seed/catalog.seeder.js';

async function runSeed(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  if (config.isProduction) {
    throw new Error(LOG_MESSAGES.SEED_REFUSED_IN_PRODUCTION);
  }

  const pool = createPool(config.db, logger);
  try {
    logger.info(LOG_MESSAGES.SEED_STARTED);
    const summary = await seedCatalog(createDatabase(pool));
    logger.info(summary, LOG_MESSAGES.SEED_COMPLETE);
  } finally {
    await pool.end();
  }
}

try {
  await runSeed();
  process.exitCode = EXIT_CODES.SUCCESS;
} catch (error) {
  createBootstrapLogger().fatal({ err: error }, LOG_MESSAGES.SEED_FAILED);
  process.exitCode = EXIT_CODES.FAILURE;
}
