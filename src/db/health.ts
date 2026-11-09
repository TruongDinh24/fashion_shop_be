import type { Pool } from 'pg';
import { DB_PING_QUERY, ENV_DEFAULTS } from '../constants/app.constants.js';
import { LOG_MESSAGES } from '../constants/error-messages.constants.js';
import type { AppLogger } from '../lib/logger.js';

/** Minimal surface of a pg Pool needed to run the readiness probe. */
export type QueryablePool = Pick<Pool, 'query'>;

export interface PingOptions {
  readonly timeoutMs?: number;
  readonly logger?: AppLogger;
}

class PingTimeoutError extends Error {
  public readonly timeoutMs: number;

  public constructor(timeoutMs: number) {
    super(LOG_MESSAGES.DB_PING_TIMEOUT);
    this.name = 'PingTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

async function withTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new PingTimeoutError(timeoutMs));
    }, timeoutMs);
  });
  try {
    return await Promise.race([task, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run `SELECT 1` against the pool under a timeout.
 * Resolves `true` when the database answers in time, `false` otherwise.
 * Never rejects; failures are logged at warn level when a logger is given.
 */
export async function pingDatabase(
  pool: QueryablePool,
  options: PingOptions = {},
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? ENV_DEFAULTS.DB_HEALTHCHECK_TIMEOUT_MS;
  try {
    await withTimeout(pool.query(DB_PING_QUERY), timeoutMs);
    return true;
  } catch (error) {
    options.logger?.warn({ err: error }, LOG_MESSAGES.DB_PING_FAILED);
    return false;
  }
}
