import 'dotenv/config';
import type { Express } from 'express';
import type { Pool } from 'pg';
import { createApp } from '../../src/app.js';
import { parseEnv, type AppConfig } from '../../src/config/env.js';
import type { EnvInput } from '../../src/config/env.schema.js';
import { createPool } from '../../src/db/pool.js';
import type { StorageService } from '../../src/modules/admin-uploads/storage.types.js';
import { createLogger, type AppLogger } from '../../src/lib/logger.js';

/** Matches the postgres-test service defaults in docker-compose.yml. */
export const DEFAULT_TEST_DATABASE_URL =
  'postgres://fashionshop_test:fashionshop_test@localhost:5433/fashionshop_test';

/** Signing secret used by tests (>= 32 chars, never used outside tests). */
export const TEST_JWT_SECRET = 'test-secret-that-is-at-least-32-chars-long';

/** Database URL used by integration tests. Never points at the main DB. */
export function testDatabaseUrl(): string {
  return process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
}

/** Minimal valid env for tests; override any variable per test. */
export function buildTestEnv(overrides: EnvInput = {}): EnvInput {
  return {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: testDatabaseUrl(),
    JWT_SECRET: TEST_JWT_SECRET,
    RATE_LIMIT_MAX: '10000',
    AUTH_RATE_LIMIT_MAX: '10000',
    IMPORT_RATE_LIMIT_MAX: '10000',
    DB_CONNECTION_TIMEOUT_MS: '3000',
    DB_HEALTHCHECK_TIMEOUT_MS: '2000',
    ...overrides,
  };
}

export function buildTestConfig(overrides: EnvInput = {}): AppConfig {
  return parseEnv(buildTestEnv(overrides));
}

export interface TestApp {
  readonly app: Express;
  readonly config: AppConfig;
  readonly logger: AppLogger;
  readonly pool: Pool;
}

/**
 * Build an app wired to a real pg Pool (which only connects lazily, on the
 * first query). Callers must `await pool.end()` in afterAll.
 */
export function createTestApp(overrides: EnvInput = {}, storage?: StorageService): TestApp {
  const config = buildTestConfig(overrides);
  const logger = createLogger(config);
  const pool = createPool(config.db, logger);
  const deps = { config, logger, pool, ...(storage === undefined ? {} : { storage }) };
  return { app: createApp(deps), config, logger, pool };
}
