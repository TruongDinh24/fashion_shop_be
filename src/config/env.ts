import { z } from 'zod';
import type { LogLevel, NodeEnv } from '../constants/app.constants.js';
import { LOG_MESSAGES } from '../constants/error-messages.constants.js';
import { envSchema, type Env, type EnvInput } from './env.schema.js';

/** Database connection settings. */
export interface DatabaseConfig {
  readonly url: string;
  readonly poolMax: number;
  readonly idleTimeoutMs: number;
  readonly connectionTimeoutMs: number;
  readonly healthcheckTimeoutMs: number;
  readonly ssl: boolean;
  readonly verifyOnBoot: boolean;
}

/** HTTP server settings. */
export interface ServerConfig {
  readonly port: number;
  readonly host: string;
  readonly trustProxy: boolean | number | string;
  readonly shutdownTimeoutMs: number;
}

/** Security middleware settings. */
export interface SecurityConfig {
  readonly corsOrigins: readonly string[];
  readonly rateLimit: {
    readonly windowMs: number;
    readonly max: number;
  };
}

/** Authentication settings. */
export interface AuthConfig {
  readonly jwtSecret: string;
  readonly jwtExpiresIn: string;
  readonly rateLimit: {
    readonly windowMs: number;
    readonly max: number;
  };
}

/** Admin Excel product import settings. */
export interface ProductImportConfig {
  readonly rateLimit: {
    readonly windowMs: number;
    readonly max: number;
  };
}

/** Cloudinary account credentials. */
export interface CloudinaryConfig {
  readonly cloudName: string;
  readonly apiKey: string;
  readonly apiSecret: string;
}

/** Image storage settings. `cloudinary` is undefined when the credentials are not set. */
export interface StorageConfig {
  readonly cloudinary: CloudinaryConfig | undefined;
}

/** Fully typed, immutable application configuration. */
export interface AppConfig {
  readonly env: NodeEnv;
  readonly isProduction: boolean;
  readonly isDevelopment: boolean;
  readonly isTest: boolean;
  readonly server: ServerConfig;
  readonly log: { readonly level: LogLevel };
  readonly security: SecurityConfig;
  readonly db: DatabaseConfig;
  readonly auth: AuthConfig;
  readonly productImport: ProductImportConfig;
  readonly storage: StorageConfig;
}

/** Thrown when environment variables fail validation. */
export class EnvValidationError extends Error {
  public readonly issues: string;

  public constructor(issues: string) {
    super(`${LOG_MESSAGES.INVALID_ENV}:\n${issues}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/** Recursively freeze a plain object graph. */
function deepFreeze<T extends object>(value: T): Readonly<T> {
  for (const nested of Object.values(value) as unknown[]) {
    if (typeof nested === 'object' && nested !== null && !Object.isFrozen(nested)) {
      deepFreeze(nested);
    }
  }
  return Object.freeze(value);
}

/** All three credentials are present together or absent together (checked by the schema). */
function toCloudinaryConfig(env: Env): CloudinaryConfig | undefined {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey } = env;
  const { CLOUDINARY_API_SECRET: apiSecret } = env;
  if (cloudName === undefined || apiKey === undefined || apiSecret === undefined) {
    return undefined;
  }
  return { cloudName, apiKey, apiSecret };
}

function toAppConfig(env: Env): AppConfig {
  return deepFreeze({
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    isDevelopment: env.NODE_ENV === 'development',
    isTest: env.NODE_ENV === 'test',
    server: {
      port: env.PORT,
      host: env.HOST,
      trustProxy: env.TRUST_PROXY,
      shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    },
    log: { level: env.LOG_LEVEL },
    security: {
      corsOrigins: env.CORS_ORIGINS,
      rateLimit: {
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: env.RATE_LIMIT_MAX,
      },
    },
    db: {
      url: env.DATABASE_URL,
      poolMax: env.DB_POOL_MAX,
      idleTimeoutMs: env.DB_POOL_IDLE_TIMEOUT_MS,
      connectionTimeoutMs: env.DB_CONNECTION_TIMEOUT_MS,
      healthcheckTimeoutMs: env.DB_HEALTHCHECK_TIMEOUT_MS,
      ssl: env.DB_SSL,
      verifyOnBoot: env.DB_VERIFY_ON_BOOT,
    },
    auth: {
      jwtSecret: env.JWT_SECRET,
      jwtExpiresIn: env.JWT_EXPIRES_IN,
      rateLimit: {
        windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
        max: env.AUTH_RATE_LIMIT_MAX,
      },
    },
    productImport: {
      rateLimit: {
        windowMs: env.IMPORT_RATE_LIMIT_WINDOW_MS,
        max: env.IMPORT_RATE_LIMIT_MAX,
      },
    },
    storage: { cloudinary: toCloudinaryConfig(env) },
  });
}

/**
 * Validate a raw env source and return a frozen, typed AppConfig.
 * Pure function: does not read `process.env` unless it is passed in.
 * @throws EnvValidationError when any variable is missing or invalid.
 */
export function parseEnv(source: EnvInput): AppConfig {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(z.prettifyError(result.error));
  }
  return toAppConfig(result.data);
}

/** Load the configuration from `process.env`. */
export function loadConfig(): AppConfig {
  return parseEnv(process.env);
}
