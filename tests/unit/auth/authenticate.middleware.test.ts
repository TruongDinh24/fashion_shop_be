import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { RES_LOCALS_KEYS } from '../../../src/constants/app.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { createLogger } from '../../../src/lib/logger.js';
import { authenticate, requireRole } from '../../../src/middlewares/authenticate.middleware.js';
import { errorHandlerMiddleware } from '../../../src/middlewares/error-handler.middleware.js';
import { requestIdMiddleware } from '../../../src/middlewares/request-id.middleware.js';
import { createTokenService } from '../../../src/modules/auth/token.js';
import { buildTestConfig, TEST_JWT_SECRET } from '../../helpers/test-app.js';

const USER_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d1111';
const tokens = createTokenService({ secret: TEST_JWT_SECRET, expiresIn: '1h' });

function buildApp(): Express {
  const app = express();
  app.use(requestIdMiddleware());
  app.get('/private', authenticate(tokens), (_req, res) => {
    res.json(res.locals[RES_LOCALS_KEYS.AUTH_USER]);
  });
  app.get('/admin', authenticate(tokens), requireRole('admin'), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: true }));
  return app;
}

describe('authenticate middleware', () => {
  it('exposes the verified identity on res.locals', async () => {
    const token = await tokens.sign({ userId: USER_ID, role: 'customer' });

    const response = await request(buildApp())
      .get('/private')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.body).toEqual({ userId: USER_ID, role: 'customer' });
  });

  it.each([
    ['no header', undefined],
    ['wrong scheme', 'Basic abc'],
    ['empty bearer', 'Bearer '],
    ['garbage token', 'Bearer not-a-jwt'],
  ])('rejects %s with 401', async (_label, header) => {
    const call = request(buildApp()).get('/private');
    const response = await (header === undefined ? call : call.set('Authorization', header));

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(response.body).toMatchObject({ success: false });
  });

  it('reports INVALID_TOKEN for a bad token', async () => {
    const response = await request(buildApp())
      .get('/private')
      .set('Authorization', 'Bearer not-a-jwt');

    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.INVALID_TOKEN } });
  });
});

describe('requireRole middleware', () => {
  it('fails closed with 401 when authenticate() was forgotten', async () => {
    const app = express();
    app.use(requestIdMiddleware());
    app.get('/unguarded', requireRole('admin'), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(
      errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: true }),
    );

    const response = await request(app).get('/unguarded');

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('allows the required role', async () => {
    const token = await tokens.sign({ userId: USER_ID, role: 'admin' });

    const response = await request(buildApp())
      .get('/admin')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(HTTP_STATUS.OK);
  });

  it('forbids other roles with 403', async () => {
    const token = await tokens.sign({ userId: USER_ID, role: 'customer' });

    const response = await request(buildApp())
      .get('/admin')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.FORBIDDEN } });
  });
});
