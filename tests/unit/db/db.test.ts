import { Pool, type QueryResult } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../../../src/db/client.js';
import { pingDatabase, type QueryablePool } from '../../../src/db/health.js';
import { createPool } from '../../../src/db/pool.js';
import { createLogger } from '../../../src/lib/logger.js';
import { buildTestConfig } from '../../helpers/test-app.js';

const EMPTY_RESULT: QueryResult = { command: 'SELECT', rowCount: 1, oid: 0, rows: [], fields: [] };

function stubPool(query: () => Promise<QueryResult>): QueryablePool {
  return { query } as QueryablePool;
}

describe('pingDatabase', () => {
  it('resolves true when the query succeeds', async () => {
    await expect(pingDatabase(stubPool(() => Promise.resolve(EMPTY_RESULT)))).resolves.toBe(true);
  });

  it('resolves false and logs when the query fails', async () => {
    const logger = createLogger(buildTestConfig());
    const warnSpy = vi.fn();
    vi.spyOn(logger, 'warn').mockImplementation(warnSpy);

    const result = await pingDatabase(
      stubPool(() => Promise.reject(new Error('down'))),
      { logger },
    );

    expect(result).toBe(false);
    expect(warnSpy).toHaveBeenCalledOnce();
  });

  it('resolves false when the query exceeds the timeout', async () => {
    const hanging = stubPool(() => new Promise<QueryResult>(() => undefined));

    await expect(pingDatabase(hanging, { timeoutMs: 10 })).resolves.toBe(false);
  });
});

describe('createPool / createDatabase', () => {
  const pools: Pool[] = [];

  afterEach(async () => {
    await Promise.all(pools.map((pool) => pool.end()));
    pools.length = 0;
  });

  it('creates a lazily-connecting pool configured from DatabaseConfig', () => {
    const config = buildTestConfig({ DB_POOL_MAX: '7' });
    const pool = createPool(config.db, createLogger(config));
    pools.push(pool);

    expect(pool).toBeInstanceOf(Pool);
    expect(pool.options.max).toBe(7);
    expect(pool.totalCount).toBe(0);
  });

  it('logs idle client errors instead of crashing', () => {
    const config = buildTestConfig();
    const logger = createLogger(config);
    const errorSpy = vi.fn();
    vi.spyOn(logger, 'error').mockImplementation(errorSpy);
    const pool = createPool(config.db, logger);
    pools.push(pool);

    pool.emit('error', new Error('idle client died'));

    expect(errorSpy).toHaveBeenCalledOnce();
  });

  it('builds a drizzle instance on top of the pool', () => {
    const config = buildTestConfig();
    const pool = createPool(config.db, createLogger(config));
    pools.push(pool);

    const db = createDatabase(pool);

    expect(db.$client).toBe(pool);
  });
});
