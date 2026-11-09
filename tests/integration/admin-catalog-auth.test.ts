/**
 * Who may call the admin attribute endpoints (brands, categories, sports, colors, options).
 * Every route of every entity is checked, on the real test database.
 */
import type { Express } from 'express';
import request, { type Test } from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import { ADMIN_PATHS, UNKNOWN_ID, type ErrorBody } from '../helpers/admin-catalog-api.js';

const UNKNOWN_CODE = 'ghost';
const NAMES = { vi: { name: 'Thử' } } as const;

type Operation = (app: Express) => Test;

function crudOperations(
  label: string,
  base: string,
  itemKey: string,
  createBody: object,
  patchBody: object,
): readonly (readonly [string, Operation])[] {
  return [
    [`GET ${label}`, (app) => request(app).get(base)],
    [`GET ${label}/:key`, (app) => request(app).get(`${base}/${itemKey}`)],
    [`POST ${label}`, (app) => request(app).post(base).send(createBody)],
    [`PATCH ${label}/:key`, (app) => request(app).patch(`${base}/${itemKey}`).send(patchBody)],
    [`DELETE ${label}/:key`, (app) => request(app).delete(`${base}/${itemKey}`)],
  ];
}

const OPERATIONS: readonly (readonly [string, Operation])[] = [
  ...crudOperations(
    '/admin/brands',
    ADMIN_PATHS.BRANDS,
    UNKNOWN_ID,
    { name: 'Nike' },
    { name: 'X' },
  ),
  ...crudOperations(
    '/admin/categories',
    ADMIN_PATHS.CATEGORIES,
    UNKNOWN_ID,
    { translations: NAMES },
    { sortOrder: 1 },
  ),
  ...crudOperations(
    '/admin/sports',
    ADMIN_PATHS.SPORTS,
    UNKNOWN_ID,
    { translations: NAMES },
    { translations: { vi: { name: 'X' } } },
  ),
  ...crudOperations(
    '/admin/colors',
    ADMIN_PATHS.COLORS,
    UNKNOWN_CODE,
    { code: 'teal', labels: { vi: 'Xanh ngọc' } },
    { hex: '#008080' },
  ),
  ['GET /admin/catalog/options', (app) => request(app).get(ADMIN_PATHS.OPTIONS)],
];

function withToken(call: Test, token: string | undefined): Test {
  return token === undefined ? call : call.set('Authorization', `Bearer ${token}`);
}

describe('admin attribute endpoints: authorization (real database)', () => {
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

  it('honours a promotion made with SQL immediately, for every entity', async () => {
    const user = await context.registerCustomer();
    const paths = [
      ADMIN_PATHS.BRANDS,
      ADMIN_PATHS.CATEGORIES,
      ADMIN_PATHS.SPORTS,
      ADMIN_PATHS.COLORS,
      ADMIN_PATHS.OPTIONS,
    ];

    for (const path of paths) {
      const before = await request(context.testApp.app)
        .get(path)
        .set('Authorization', `Bearer ${user.token}`);
      expect(before.status).toBe(HTTP_STATUS.FORBIDDEN);
    }

    await context.setRole(user.id, 'admin');

    for (const path of paths) {
      const after = await request(context.testApp.app)
        .get(path)
        .set('Authorization', `Bearer ${user.token}`);
      expect(after.status).toBe(HTTP_STATUS.OK);
    }
  });
});
