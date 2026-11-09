import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { UserRole } from '../../../src/constants/auth.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { createLogger } from '../../../src/lib/logger.js';
import { authenticate } from '../../../src/middlewares/authenticate.middleware.js';
import { authorizeRole, type RoleLookup } from '../../../src/middlewares/authorize.middleware.js';
import { errorHandlerMiddleware } from '../../../src/middlewares/error-handler.middleware.js';
import { requestIdMiddleware } from '../../../src/middlewares/request-id.middleware.js';
import { createTokenService } from '../../../src/modules/auth/token.js';
import { buildTestConfig, TEST_JWT_SECRET } from '../../helpers/test-app.js';

const USER_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d2222';
const tokens = createTokenService({ secret: TEST_JWT_SECRET, expiresIn: '1h' });

function lookupReturning(role: UserRole | undefined): {
  readonly lookup: RoleLookup;
  readonly findById: ReturnType<typeof vi.fn<RoleLookup['findById']>>;
} {
  const findById = vi.fn<RoleLookup['findById']>(() =>
    Promise.resolve(role === undefined ? undefined : { role }),
  );
  return { lookup: { findById }, findById };
}

function buildApp(lookup: RoleLookup): Express {
  const app = express();
  app.use(requestIdMiddleware());
  app.get('/admin', authenticate(tokens), authorizeRole(lookup, 'admin'), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: true }));
  return app;
}

describe('authorizeRole middleware', () => {
  it('allows a user whose CURRENT database role is allowed, whatever the token says', async () => {
    // The token was issued while the user was still a customer.
    const token = await tokens.sign({ userId: USER_ID, role: 'customer' });
    const { lookup, findById } = lookupReturning('admin');

    const response = await request(buildApp(lookup))
      .get('/admin')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(findById).toHaveBeenCalledWith(USER_ID);
  });

  it('forbids a user demoted in the database even if the token still says admin', async () => {
    const token = await tokens.sign({ userId: USER_ID, role: 'admin' });
    const { lookup } = lookupReturning('customer');

    const response = await request(buildApp(lookup))
      .get('/admin')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
    expect(response.body).toMatchObject({ success: false, error: { code: ERROR_CODES.FORBIDDEN } });
  });

  it('rejects with 401 INVALID_TOKEN when the account no longer exists', async () => {
    const token = await tokens.sign({ userId: USER_ID, role: 'admin' });
    const { lookup } = lookupReturning(undefined);

    const response = await request(buildApp(lookup))
      .get('/admin')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.INVALID_TOKEN } });
  });

  it('answers 401 without a token and never queries the database', async () => {
    const { lookup, findById } = lookupReturning('admin');

    const response = await request(buildApp(lookup)).get('/admin');

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(findById).not.toHaveBeenCalled();
  });

  it('fails closed with 401 when authenticate() was forgotten', async () => {
    const { lookup } = lookupReturning('admin');
    const app = express();
    app.use(requestIdMiddleware());
    app.get('/unguarded', authorizeRole(lookup, 'admin'), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(
      errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: true }),
    );

    const response = await request(app).get('/unguarded');

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });
});
