/** Application-wide defaults and fixed values. */

export const NODE_ENVS = Object.freeze(['development', 'test', 'production'] as const);
export type NodeEnv = (typeof NODE_ENVS)[number];

export const LOG_LEVELS = Object.freeze([
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const);
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Defaults applied by the env schema when a variable is not provided. */
export const ENV_DEFAULTS = Object.freeze({
  NODE_ENV: 'development',
  PORT: 3000,
  HOST: '0.0.0.0',
  TRUST_PROXY: 'false',
  LOG_LEVEL: 'info',
  CORS_ORIGINS: '',
  RATE_LIMIT_WINDOW_MS: 15 * 60 * 1000,
  RATE_LIMIT_MAX: 100,
  SHUTDOWN_TIMEOUT_MS: 10_000,
  DB_POOL_MAX: 10,
  DB_POOL_IDLE_TIMEOUT_MS: 30_000,
  DB_CONNECTION_TIMEOUT_MS: 5_000,
  DB_HEALTHCHECK_TIMEOUT_MS: 2_000,
  DB_SSL: false,
  DB_VERIFY_ON_BOOT: true,
  JWT_EXPIRES_IN: '1h',
  AUTH_RATE_LIMIT_WINDOW_MS: 15 * 60 * 1000,
  AUTH_RATE_LIMIT_MAX: 20,
  /** Excel product imports per client and window (each one can write hundreds of rows). */
  IMPORT_RATE_LIMIT_WINDOW_MS: 15 * 60 * 1000,
  IMPORT_RATE_LIMIT_MAX: 30,
} as const);

/** Network port bounds. */
export const PORT_RANGE = Object.freeze({ MIN: 1, MAX: 65_535 } as const);

/** Max size of a JSON request body accepted by express.json(). */
export const JSON_BODY_LIMIT = '100kb';

/** Header used to propagate request correlation ids. */
export const REQUEST_ID_HEADER = 'x-request-id';

/** Max accepted length of an inbound request id header. */
export const REQUEST_ID_MAX_LENGTH = 128;

/** Allowed characters for an inbound request id (alnum, dash, underscore, dot, colon). */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]+$/;

/** Value of CORS_ORIGINS that allows any origin. */
export const CORS_WILDCARD = '*';

/** Separator for CSV-style env values. */
export const CSV_SEPARATOR = ',';

/** Literal string values accepted as booleans in env vars. */
export const BOOLEAN_STRINGS = Object.freeze({
  TRUE: ['true', '1', 'yes', 'on'],
  FALSE: ['false', '0', 'no', 'off', ''],
} as const);

/** Query used by the database readiness probe. */
export const DB_PING_QUERY = 'SELECT 1';

/** Paths used by drizzle-kit and the migration runner. */
export const DB_PATHS = Object.freeze({
  SCHEMA: './src/db/schema/index.ts',
  MIGRATIONS: './src/db/migrations',
} as const);

/** Process exit codes. */
export const EXIT_CODES = Object.freeze({
  SUCCESS: 0,
  FAILURE: 1,
} as const);

/** OS signals that trigger a graceful shutdown. */
export const SHUTDOWN_SIGNALS = Object.freeze(['SIGINT', 'SIGTERM'] as const);
export type ShutdownSignal = (typeof SHUTDOWN_SIGNALS)[number];

/** Paths redacted from structured logs. */
export const LOG_REDACT_PATHS = Object.freeze([
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'password',
  '*.password',
  'body.password',
  'req.body.password',
  '*.passwordHash',
  '*.accessToken',
  '*.token',
] as const);

export const LOG_REDACT_CENSOR = '[REDACTED]';

/** pino-pretty transport (development only). */
export const PINO_PRETTY = Object.freeze({
  TARGET: 'pino-pretty',
  TRANSLATE_TIME: 'SYS:standard',
  IGNORE: 'pid,hostname',
} as const);

/** Access-log level per response outcome. */
export const HTTP_LOG_LEVELS = Object.freeze({
  SERVER_ERROR: 'error',
  CLIENT_ERROR: 'warn',
  SUCCESS: 'info',
} as const);

/** Keys used on `res.locals`. */
export const RES_LOCALS_KEYS = Object.freeze({
  VALIDATED: 'validated',
  AUTH_USER: 'authUser',
} as const);

/** Request parts that the validate middleware can check. */
export const REQUEST_PARTS = Object.freeze(['body', 'query', 'params'] as const);
export type RequestPart = (typeof REQUEST_PARTS)[number];

/** Separator used when flattening validation issue paths. */
export const ISSUE_PATH_SEPARATOR = '.';

/** Rate-limit standard headers draft version for express-rate-limit. */
export const RATE_LIMIT_HEADERS_DRAFT = 'draft-8';

/** Response body status reported by the liveness probe. */
export const HEALTH_STATUS = Object.freeze({
  OK: 'ok',
} as const);

/** Express setting names. */
export const EXPRESS_SETTINGS = Object.freeze({
  X_POWERED_BY: 'x-powered-by',
  TRUST_PROXY: 'trust proxy',
} as const);
