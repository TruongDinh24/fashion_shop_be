/**
 * Who may call the admin product endpoints (real test database, see TEST_DATABASE_URL in .env).
 * Admins are created with SQL; the role is read from the database on every request.
 */
import type { Express } from 'express';
import request, { type Test } from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import {
  ADMIN_PRODUCTS_PATH,
  TEST_PASSWORD,
  useAdminTestContext,
} from '../helpers/admin-test-context.js';
import { validCreatePayload, type ErrorBody } from '../helpers/admin-product-payloads.js';

const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

type Operation = (app: Express) => Test;

const OPERATIONS: readonly (readonly [string, Operation])[] = [
  ['GET /admin/products', (app) => request(app).get(ADMIN_PRODUCTS_PATH)],
  ['GET /admin/products/:id', (app) => request(app).get(`${ADMIN_PRODUCTS_PATH}/${UNKNOWN_ID}`)],
  [
    'POST /admin/products',
    (app) => request(app).post(ADMIN_PRODUCTS_PATH).send(validCreatePayload()),
  ],
  [
    'PATCH /admin/products/:id',
    (app) => request(app).patch(`${ADMIN_PRODUCTS_PATH}/${UNKNOWN_ID}`).send({ status: 'active' }),
  ],
  [
    'DELETE /admin/products/:id',
    (app) => request(app).delete(`${ADMIN_PRODUCTS_PATH}/${UNKNOWN_ID}`),
  ],
];

function withToken(call: Test, token: string | undefined): Test {
  return token === undefined ? call : call.set('Authorization', `Bearer ${token}`);
}

describe('admin product endpoints: authorization (real database)', () => {
  const context = useAdminTestContext();

  describe.each(OPERATIONS)('%s', (_name, operation) => {
    it('answers 401 without a token', async () => {
      const response = await withToken(operation(context.testApp.app), undefined);

      expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
      expect((response.body as ErrorBody).success).toBe(false);
    });

    it('answers 401 for a garbage token', async () => {
      const response = await withToken(operation(context.testApp.app), 'not-a-jwt');

      expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    });

    it('answers 403 FORBIDDEN for a customer', async () => {
      const customer = await context.registerCustomer();

      const response = await withToken(operation(context.testApp.app), customer.token);

      expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('lets an admin through (never 401/403)', async () => {
      const admin = await context.registerAdmin();

      const response = await withToken(operation(context.testApp.app), admin.token);

      expect(response.status).not.toBe(HTTP_STATUS.UNAUTHORIZED);
      expect(response.status).not.toBe(HTTP_STATUS.FORBIDDEN);
    });
  });

  it('honours a promotion made with SQL immediately, without logging in again', async () => {
    const user = await context.registerCustomer();
    const before = await request(context.testApp.app)
      .get(ADMIN_PRODUCTS_PATH)
      .set('Authorization', `Bearer ${user.token}`);
    expect(before.status).toBe(HTTP_STATUS.FORBIDDEN);

    await context.setRole(user.id, 'admin');

    const after = await request(context.testApp.app)
      .get(ADMIN_PRODUCTS_PATH)
      .set('Authorization', `Bearer ${user.token}`);
    expect(after.status).toBe(HTTP_STATUS.OK);
  });

  it('honours a demotion made with SQL immediately, even though the token still says admin', async () => {
    const admin = await context.registerAdmin();
    const adminLogin = await context.login(admin.email, TEST_PASSWORD);
    const allowed = await request(context.testApp.app)
      .get(ADMIN_PRODUCTS_PATH)
      .set('Authorization', `Bearer ${adminLogin}`);
    expect(allowed.status).toBe(HTTP_STATUS.OK);

    await context.setRole(admin.id, 'customer');

    const denied = await request(context.testApp.app)
      .get(ADMIN_PRODUCTS_PATH)
      .set('Authorization', `Bearer ${adminLogin}`);
    expect(denied.status).toBe(HTTP_STATUS.FORBIDDEN);
  });

  it('works for an admin inserted with a plain SQL INSERT (the documented bootstrap)', async () => {
    const email = 'sql-admin@example.com';
    await context.insertAdminWithSql(email, TEST_PASSWORD);

    const token = await context.login(email, TEST_PASSWORD);
    const response = await request(context.testApp.app)
      .get(ADMIN_PRODUCTS_PATH)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(HTTP_STATUS.OK);
  });

  it('rejects a valid token whose account was deleted', async () => {
    const admin = await context.registerAdmin();
    await context.testApp.pool.query('DELETE FROM users WHERE id = $1', [admin.id]);

    const response = await request(context.testApp.app)
      .get(ADMIN_PRODUCTS_PATH)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.INVALID_TOKEN);
  });
});
