import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from '../../../src/config/env.js';
import { ENV_DEFAULTS } from '../../../src/constants/app.constants.js';

const DATABASE_URL = 'postgres://user:pass@localhost:5432/db';
const JWT_SECRET = 'test-secret-that-is-at-least-32-chars-long';

describe('parseEnv', () => {
  it('applies defaults when only required variables are set', () => {
    const config = parseEnv({ DATABASE_URL, JWT_SECRET });

    expect(config.env).toBe(ENV_DEFAULTS.NODE_ENV);
    expect(config.isDevelopment).toBe(true);
    expect(config.isProduction).toBe(false);
    expect(config.server.port).toBe(ENV_DEFAULTS.PORT);
    expect(config.server.host).toBe(ENV_DEFAULTS.HOST);
    expect(config.server.trustProxy).toBe(false);
    expect(config.security.corsOrigins).toEqual([]);
    expect(config.db.ssl).toBe(false);
    expect(config.db.verifyOnBoot).toBe(true);
    expect(config.db.url).toBe(DATABASE_URL);
  });

  it('parses a fully specified valid environment', () => {
    const config = parseEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      HOST: '127.0.0.1',
      LOG_LEVEL: 'warn',
      DATABASE_URL,
      JWT_SECRET,
      DB_POOL_MAX: '20',
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_MAX: '50',
      SHUTDOWN_TIMEOUT_MS: '5000',
    });

    expect(config.isProduction).toBe(true);
    expect(config.server.port).toBe(8080);
    expect(config.log.level).toBe('warn');
    expect(config.db.poolMax).toBe(20);
    expect(config.security.rateLimit).toEqual({ windowMs: 60000, max: 50 });
    expect(config.server.shutdownTimeoutMs).toBe(5000);
  });

  it('throws EnvValidationError when DATABASE_URL is missing', () => {
    expect(() => parseEnv({})).toThrow(EnvValidationError);
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-postgres DATABASE_URL', () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://localhost/db' })).toThrow(EnvValidationError);
  });

  it.each([['0'], ['70000'], ['abc'], ['3.5']])('rejects invalid PORT %s', (port) => {
    expect(() => parseEnv({ DATABASE_URL, JWT_SECRET, PORT: port })).toThrow(/PORT/);
  });

  it('rejects an unknown NODE_ENV and LOG_LEVEL', () => {
    expect(() => parseEnv({ DATABASE_URL, JWT_SECRET, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ DATABASE_URL, JWT_SECRET, LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['yes', true],
    ['false', false],
    ['0', false],
    ['off', false],
  ])('coerces DB_SSL=%s to %s', (raw, expected) => {
    expect(parseEnv({ DATABASE_URL, JWT_SECRET, DB_SSL: raw }).db.ssl).toBe(expected);
  });

  it('rejects an unrecognized boolean string', () => {
    expect(() => parseEnv({ DATABASE_URL, JWT_SECRET, DB_VERIFY_ON_BOOT: 'maybe' })).toThrow(
      /DB_VERIFY_ON_BOOT/,
    );
  });

  it('splits CORS_ORIGINS CSV, trimming blanks and duplicates', () => {
    const config = parseEnv({
      DATABASE_URL,
      JWT_SECRET,
      CORS_ORIGINS: ' http://a.test , http://b.test,,http://a.test ',
    });

    expect(config.security.corsOrigins).toEqual(['http://a.test', 'http://b.test']);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['2', 2],
    ['loopback', 'loopback'],
    ['10.0.0.0/8,127.0.0.1', '10.0.0.0/8,127.0.0.1'],
  ])('parses TRUST_PROXY=%s', (raw, expected) => {
    expect(parseEnv({ DATABASE_URL, JWT_SECRET, TRUST_PROXY: raw }).server.trustProxy).toEqual(
      expected,
    );
  });

  it('returns a deeply frozen config', () => {
    const config = parseEnv({ DATABASE_URL, JWT_SECRET, CORS_ORIGINS: 'http://a.test' });

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.db)).toBe(true);
    expect(Object.isFrozen(config.security.rateLimit)).toBe(true);
    expect(Object.isFrozen(config.security.corsOrigins)).toBe(true);
    expect(Object.isFrozen(config.auth.rateLimit)).toBe(true);
  });

  describe('storage settings', () => {
    const CREDENTIALS = {
      CLOUDINARY_CLOUD_NAME: 'demo-cloud',
      CLOUDINARY_API_KEY: '123456789012345',
      CLOUDINARY_API_SECRET: 'cloudinary-secret',
    };

    it('leaves Cloudinary unconfigured when no credential is set', () => {
      expect(parseEnv({ DATABASE_URL, JWT_SECRET }).storage.cloudinary).toBeUndefined();
    });

    it('treats empty values (KEY= in .env) as not set', () => {
      const config = parseEnv({
        DATABASE_URL,
        JWT_SECRET,
        CLOUDINARY_CLOUD_NAME: '',
        CLOUDINARY_API_KEY: '  ',
        CLOUDINARY_API_SECRET: '',
      });

      expect(config.storage.cloudinary).toBeUndefined();
    });

    it('reads the three credentials into a frozen config', () => {
      const { storage } = parseEnv({ DATABASE_URL, JWT_SECRET, ...CREDENTIALS });

      expect(storage.cloudinary).toEqual({
        cloudName: CREDENTIALS.CLOUDINARY_CLOUD_NAME,
        apiKey: CREDENTIALS.CLOUDINARY_API_KEY,
        apiSecret: CREDENTIALS.CLOUDINARY_API_SECRET,
      });
      expect(Object.isFrozen(storage.cloudinary)).toBe(true);
    });

    it.each(Object.keys(CREDENTIALS))('rejects a partial set that lacks %s', (missing) => {
      const partial = Object.fromEntries(
        Object.entries(CREDENTIALS).filter(([key]) => key !== missing),
      );

      expect(() => parseEnv({ DATABASE_URL, JWT_SECRET, ...partial })).toThrow(new RegExp(missing));
    });
  });

  describe('auth settings', () => {
    it('applies defaults for expiry and rate limit', () => {
      const { auth } = parseEnv({ DATABASE_URL, JWT_SECRET });

      expect(auth.jwtSecret).toBe(JWT_SECRET);
      expect(auth.jwtExpiresIn).toBe(ENV_DEFAULTS.JWT_EXPIRES_IN);
      expect(auth.rateLimit).toEqual({
        windowMs: ENV_DEFAULTS.AUTH_RATE_LIMIT_WINDOW_MS,
        max: ENV_DEFAULTS.AUTH_RATE_LIMIT_MAX,
      });
    });

    it('requires JWT_SECRET', () => {
      expect(() => parseEnv({ DATABASE_URL })).toThrow(/JWT_SECRET/);
    });

    it('rejects a JWT_SECRET shorter than 32 characters', () => {
      expect(() => parseEnv({ DATABASE_URL, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/);
    });

    it.each(['1h', '15m', '7d', '3600s'])('accepts JWT_EXPIRES_IN=%s', (raw) => {
      expect(parseEnv({ DATABASE_URL, JWT_SECRET, JWT_EXPIRES_IN: raw }).auth.jwtExpiresIn).toBe(
        raw,
      );
    });

    it.each(['', 'soon', '1 hour', '-5m'])('rejects JWT_EXPIRES_IN=%j', (raw) => {
      expect(() => parseEnv({ DATABASE_URL, JWT_SECRET, JWT_EXPIRES_IN: raw })).toThrow(
        /JWT_EXPIRES_IN/,
      );
    });
  });
});
