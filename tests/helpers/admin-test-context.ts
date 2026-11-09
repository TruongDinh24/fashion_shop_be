/**
 * Shared setup of the admin-product integration tests: a real app on the test database,
 * a fresh catalog before every test, and helpers to create customers/admins.
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import type { UserRole } from '../../src/constants/auth.constants.js';
import { API_PREFIX, ROUTES } from '../../src/constants/routes.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { pingDatabase } from '../../src/db/health.js';
import type { StorageService } from '../../src/modules/admin-uploads/storage.types.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { insertCatalogFixtures, truncateCatalog } from './catalog-fixtures.js';
import { createTestApp, type TestApp } from './test-app.js';

export const ADMIN_PRODUCTS_PATH = `${API_PREFIX}${ROUTES.ADMIN_PRODUCTS.BASE}`;
export const PUBLIC_PRODUCTS_PATH = `${API_PREFIX}${ROUTES.PRODUCTS.BASE}`;
const REGISTER_PATH = `${API_PREFIX}${ROUTES.AUTH.BASE}${ROUTES.AUTH.REGISTER}`;
const LOGIN_PATH = `${API_PREFIX}${ROUTES.AUTH.BASE}${ROUTES.AUTH.LOGIN}`;

export const TEST_PASSWORD = 'a-strong-password';
const PING_TIMEOUT_MS = 5_000;

export interface TestUser {
  readonly id: string;
  readonly email: string;
  /** Access token issued at registration/login time (its role claim is a snapshot). */
  readonly token: string;
}

interface AuthResponseBody {
  readonly data: { readonly accessToken: string; readonly user: { readonly id: string } };
}

export interface AdminTestContext {
  readonly testApp: TestApp;
  /** A customer account (role claim and database role are both `customer`). */
  registerCustomer(email?: string): Promise<TestUser>;
  /**
   * An account created through the API (so its token says `customer`) and then promoted with
   * SQL, which is how admins are created in real life.
   */
  registerAdmin(email?: string): Promise<TestUser>;
  setRole(userId: string, role: UserRole): Promise<void>;
  /** Insert an admin row directly with SQL (what the README documents) and return its id. */
  insertAdminWithSql(email: string, password: string): Promise<string>;
  login(email: string, password: string): Promise<string>;
  /** Id of the product whose Vietnamese slug is `slug`. */
  productIdBySlug(slug: string): Promise<string>;
}

/** Registers the hooks and returns the context; call it inside a `describe` block. */
export function useAdminTestContext(storage?: StorageService): AdminTestContext {
  let testApp: TestApp | undefined;
  /** Accounts created in the current test, so asking twice for the same email is harmless. */
  const accounts = new Map<string, TestUser>();

  const app = (): TestApp => {
    if (testApp === undefined) {
      throw new Error('Test app is not initialised yet');
    }
    return testApp;
  };

  beforeAll(async () => {
    testApp = createTestApp({}, storage);
    if (!(await pingDatabase(testApp.pool, { timeoutMs: PING_TIMEOUT_MS }))) {
      throw new Error('Test database is not reachable. Check TEST_DATABASE_URL in .env.');
    }
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });
  });

  beforeEach(async () => {
    accounts.clear();
    const { pool } = app();
    await pool.query('TRUNCATE TABLE users');
    await truncateCatalog(pool);
    await insertCatalogFixtures(pool);
  });

  afterAll(async () => {
    await testApp?.pool.end();
  });

  const context: AdminTestContext = {
    get testApp() {
      return app();
    },

    async registerCustomer(email = 'customer@example.com') {
      const known = accounts.get(email);
      if (known !== undefined) {
        return known;
      }
      const response = await request(app().app)
        .post(REGISTER_PATH)
        .send({ email, password: TEST_PASSWORD, fullName: 'Test Customer' });
      const body = response.body as AuthResponseBody;
      const user: TestUser = { id: body.data.user.id, email, token: body.data.accessToken };
      accounts.set(email, user);
      return user;
    },

    async registerAdmin(email = 'admin@example.com') {
      const user = await context.registerCustomer(email);
      await context.setRole(user.id, 'admin');
      return user;
    },

    async setRole(userId, role) {
      await app().pool.query('UPDATE users SET role = $1::user_role WHERE id = $2', [role, userId]);
    },

    async insertAdminWithSql(email, password) {
      const result = await app().pool.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, 'admin') RETURNING id`,
        [email, await hashPassword(password), 'SQL Admin'],
      );
      return result.rows[0]?.id ?? '';
    },

    async login(email, password) {
      const response = await request(app().app).post(LOGIN_PATH).send({ email, password });
      return (response.body as AuthResponseBody).data.accessToken;
    },

    async productIdBySlug(slug) {
      const result = await app().pool.query<{ product_id: string }>(
        "SELECT product_id FROM product_translations WHERE locale = 'vi' AND slug = $1",
        [slug],
      );
      const row = result.rows[0];
      if (row === undefined) {
        throw new Error(`No product with Vietnamese slug ${slug}`);
      }
      return row.product_id;
    },
  };

  return context;
}
