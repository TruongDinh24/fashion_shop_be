import { Pool } from 'pg';
import type { DatabaseConfig } from '../config/env.js';
import { LOG_MESSAGES } from '../constants/error-messages.constants.js';
import type { AppLogger } from '../lib/logger.js';

/**
 * Create a pg connection pool. Factory only: nothing connects until the
 * first query, and there are no module-level side effects.
 */
export function createPool(config: DatabaseConfig, logger: AppLogger): Pool {
  const pool = new Pool({
    connectionString: config.url,
    max: config.poolMax,
    idleTimeoutMillis: config.idleTimeoutMs,
    connectionTimeoutMillis: config.connectionTimeoutMs,
    ssl: config.ssl,
  });

  // An idle client can error (e.g. DB restart). Without this listener the
  // error would be emitted unhandled and crash the process.
  pool.on('error', (error) => {
    logger.error({ err: error }, LOG_MESSAGES.DB_POOL_ERROR);
  });

  return pool;
}
