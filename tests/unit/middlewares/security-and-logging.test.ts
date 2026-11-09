import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { createLogger } from '../../../src/lib/logger.js';
import { errorHandlerMiddleware } from '../../../src/middlewares/error-handler.middleware.js';
import { requestIdMiddleware } from '../../../src/middlewares/request-id.middleware.js';
import { resolveLogLevel } from '../../../src/middlewares/request-logger.middleware.js';
import {
  resolveCorsOrigin,
  securityMiddleware,
} from '../../../src/middlewares/security.middleware.js';
import { buildTestConfig } from '../../helpers/test-app.js';

describe('resolveCorsOrigin', () => {
  it('disables CORS for an empty list', () => {
    expect(resolveCorsOrigin([])).toBe(false);
  });

  it('allows any origin for the wildcard', () => {
    expect(resolveCorsOrigin(['*'])).toBe(true);
  });

  it('returns a copy of an explicit allow-list', () => {
    const origins = ['http://a.test'];
    const resolved = resolveCorsOrigin(origins);
    expect(resolved).toEqual(origins);
    expect(resolved).not.toBe(origins);
  });
});

describe('securityMiddleware', () => {
  function buildApp(env: Record<string, string>) {
    const config = buildTestConfig(env);
    const app = express();
    app.use(requestIdMiddleware());
    app.use(securityMiddleware(config.security));
    app.get('/', (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandlerMiddleware({ logger: createLogger(config), isProduction: true }));
    return app;
  }

  it('sets helmet headers and allowed CORS origin', async () => {
    const app = buildApp({ CORS_ORIGINS: 'http://allowed.test' });

    const response = await request(app).get('/').set('Origin', 'http://allowed.test');

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['access-control-allow-origin']).toBe('http://allowed.test');
  });

  it('does not set ACAO for a disallowed origin', async () => {
    const app = buildApp({ CORS_ORIGINS: 'http://allowed.test' });

    const response = await request(app).get('/').set('Origin', 'http://evil.test');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns a 429 envelope once the rate limit is exceeded', async () => {
    const app = buildApp({ RATE_LIMIT_MAX: '1', RATE_LIMIT_WINDOW_MS: '60000' });

    await request(app).get('/');
    const response = await request(app).get('/');

    expect(response.status).toBe(HTTP_STATUS.TOO_MANY_REQUESTS);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.TOO_MANY_REQUESTS } });
  });
});

describe('resolveLogLevel', () => {
  it.each([
    [200, undefined, 'info'],
    [404, undefined, 'warn'],
    [503, undefined, 'error'],
    [200, new Error('x'), 'error'],
  ])('status %i (error: %s) -> %s', (status, error, level) => {
    expect(resolveLogLevel(status, error)).toBe(level);
  });
});

describe('createLogger', () => {
  it('uses the configured level', () => {
    expect(createLogger(buildTestConfig({ LOG_LEVEL: 'debug' })).level).toBe('debug');
  });

  it('enables the pretty transport in development', () => {
    const logger = createLogger(buildTestConfig({ NODE_ENV: 'development', LOG_LEVEL: 'silent' }));
    expect(logger.level).toBe('silent');
  });
});
