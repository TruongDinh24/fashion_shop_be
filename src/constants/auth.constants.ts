/** Authentication and user-account constants. */

export const USER_ROLES = Object.freeze(['customer', 'admin'] as const);
export type UserRole = (typeof USER_ROLES)[number];

export const DEFAULT_USER_ROLE: UserRole = 'customer';

/** Length limits applied to credentials and profile fields. */
export const AUTH_LIMITS = Object.freeze({
  EMAIL_MAX: 254,
  PASSWORD_MIN: 8,
  /** Upper bound protects the hasher from oversized inputs (DoS). */
  PASSWORD_MAX: 128,
  FULL_NAME_MAX: 100,
} as const);

/** scrypt cost parameters. Stored with each hash so they can be raised later. */
export const SCRYPT_PARAMS = Object.freeze({
  COST: 2 ** 15,
  BLOCK_SIZE: 8,
  PARALLELIZATION: 1,
  KEY_LENGTH: 64,
  SALT_LENGTH: 16,
  /** 128 * COST * BLOCK_SIZE = 32 MiB is needed; leave headroom. */
  MAX_MEMORY: 64 * 1024 * 1024,
} as const);

/** Layout of a stored password hash: scheme$cost$blockSize$parallelization$salt$hash. */
export const PASSWORD_HASH_FORMAT = Object.freeze({
  SCHEME: 'scrypt',
  SEPARATOR: '$',
  ENCODING: 'base64',
  PART_COUNT: 6,
} as const);

/** Throw-away password hashed once so unknown-email logins cost the same time. */
export const DUMMY_PASSWORD = 'timing-equalizer-password';

export const JWT_ALGORITHM = 'HS256';
export const JWT_SECRET_MIN_LENGTH = 32;
/** Accepted JWT_EXPIRES_IN values, e.g. "15m", "1h", "7d". */
export const JWT_EXPIRES_IN_PATTERN = /^\d+[smhd]$/;

export const BEARER_SCHEME = 'Bearer';
export const AUTHORIZATION_SEPARATOR = ' ';
export const ROLE_CLAIM = 'role';
