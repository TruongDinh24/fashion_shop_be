import { z } from 'zod';
import { UPLOAD_ENV_MESSAGES } from '../constants/admin-uploads.constants.js';
import {
  BOOLEAN_STRINGS,
  CSV_SEPARATOR,
  ENV_DEFAULTS,
  LOG_LEVELS,
  NODE_ENVS,
  PORT_RANGE,
} from '../constants/app.constants.js';
import { JWT_EXPIRES_IN_PATTERN, JWT_SECRET_MIN_LENGTH } from '../constants/auth.constants.js';

const DATABASE_URL_PROTOCOL = /^postgres(ql)?$/;
const INTEGER_PATTERN = /^\d+$/;

/** Positive integer coerced from a string env var. */
const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

/** Boolean parsed from common string spellings ("true", "1", "yes", "off", ...). */
const booleanString = (fallback: boolean) =>
  z
    .stringbool({
      truthy: [...BOOLEAN_STRINGS.TRUE],
      falsy: [...BOOLEAN_STRINGS.FALSE],
      case: 'insensitive',
    })
    .default(fallback);

/** Comma-separated list -> trimmed, de-duplicated, non-empty string array. */
const csvList = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value) => [
      ...new Set(
        value
          .split(CSV_SEPARATOR)
          .map((item) => item.trim())
          .filter((item) => item.length > 0),
      ),
    ]);

/**
 * Express "trust proxy" value: boolean, hop count, or a raw string
 * (e.g. "loopback" or a comma-separated list of subnets).
 */
const trustProxy = z
  .string()
  .trim()
  .default(ENV_DEFAULTS.TRUST_PROXY)
  .transform((value): boolean | number | string => {
    const normalized = value.toLowerCase();
    if ((BOOLEAN_STRINGS.TRUE as readonly string[]).includes(normalized)) {
      return true;
    }
    if ((BOOLEAN_STRINGS.FALSE as readonly string[]).includes(normalized)) {
      return false;
    }
    return INTEGER_PATTERN.test(value) ? Number(value) : value;
  });

/** Optional string; an empty value (`KEY=` in .env) counts as not set. */
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

/** Schema describing every environment variable the application reads. */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(NODE_ENVS).default(ENV_DEFAULTS.NODE_ENV),
    PORT: z.coerce
      .number()
      .int()
      .min(PORT_RANGE.MIN)
      .max(PORT_RANGE.MAX)
      .default(ENV_DEFAULTS.PORT),
    HOST: z.string().trim().min(1).default(ENV_DEFAULTS.HOST),
    TRUST_PROXY: trustProxy,
    SHUTDOWN_TIMEOUT_MS: positiveInt(ENV_DEFAULTS.SHUTDOWN_TIMEOUT_MS),

    LOG_LEVEL: z.enum(LOG_LEVELS).default(ENV_DEFAULTS.LOG_LEVEL),

    CORS_ORIGINS: csvList(ENV_DEFAULTS.CORS_ORIGINS),
    RATE_LIMIT_WINDOW_MS: positiveInt(ENV_DEFAULTS.RATE_LIMIT_WINDOW_MS),
    RATE_LIMIT_MAX: positiveInt(ENV_DEFAULTS.RATE_LIMIT_MAX),

    DATABASE_URL: z.url({ protocol: DATABASE_URL_PROTOCOL }),
    DB_POOL_MAX: positiveInt(ENV_DEFAULTS.DB_POOL_MAX),
    DB_POOL_IDLE_TIMEOUT_MS: positiveInt(ENV_DEFAULTS.DB_POOL_IDLE_TIMEOUT_MS),
    DB_CONNECTION_TIMEOUT_MS: positiveInt(ENV_DEFAULTS.DB_CONNECTION_TIMEOUT_MS),
    DB_HEALTHCHECK_TIMEOUT_MS: positiveInt(ENV_DEFAULTS.DB_HEALTHCHECK_TIMEOUT_MS),
    DB_SSL: booleanString(ENV_DEFAULTS.DB_SSL),
    DB_VERIFY_ON_BOOT: booleanString(ENV_DEFAULTS.DB_VERIFY_ON_BOOT),

    JWT_SECRET: z.string().min(JWT_SECRET_MIN_LENGTH),
    JWT_EXPIRES_IN: z
      .string()
      .trim()
      .regex(JWT_EXPIRES_IN_PATTERN)
      .default(ENV_DEFAULTS.JWT_EXPIRES_IN),
    AUTH_RATE_LIMIT_WINDOW_MS: positiveInt(ENV_DEFAULTS.AUTH_RATE_LIMIT_WINDOW_MS),
    AUTH_RATE_LIMIT_MAX: positiveInt(ENV_DEFAULTS.AUTH_RATE_LIMIT_MAX),
    IMPORT_RATE_LIMIT_WINDOW_MS: positiveInt(ENV_DEFAULTS.IMPORT_RATE_LIMIT_WINDOW_MS),
    IMPORT_RATE_LIMIT_MAX: positiveInt(ENV_DEFAULTS.IMPORT_RATE_LIMIT_MAX),

    CLOUDINARY_CLOUD_NAME: optionalText,
    CLOUDINARY_API_KEY: optionalText,
    CLOUDINARY_API_SECRET: optionalText,
  })
  .superRefine((env, context) => {
    const cloudinary = {
      CLOUDINARY_CLOUD_NAME: env.CLOUDINARY_CLOUD_NAME,
      CLOUDINARY_API_KEY: env.CLOUDINARY_API_KEY,
      CLOUDINARY_API_SECRET: env.CLOUDINARY_API_SECRET,
    };
    const entries = Object.entries(cloudinary);
    const provided = entries.filter(([, value]) => value !== undefined).length;
    if (provided === 0 || provided === entries.length) {
      return;
    }
    for (const [key, value] of entries) {
      if (value === undefined) {
        context.addIssue({
          code: 'custom',
          message: UPLOAD_ENV_MESSAGES.CLOUDINARY_PARTIAL,
          path: [key],
        });
      }
    }
  });

/** Raw string input accepted by the schema (shape of process.env). */
export type EnvInput = Readonly<Record<string, string | undefined>>;

/** Parsed and coerced environment variables. */
export type Env = z.output<typeof envSchema>;
