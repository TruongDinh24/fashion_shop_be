/**
 * Auth endpoints against the real test database (see TEST_DATABASE_URL in .env).
 * The test database must exist; migrations are applied in beforeAll.
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX } from '../../src/constants/routes.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { pingDatabase } from '../../src/db/health.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

const REGISTER_PATH = `${API_PREFIX}/auth/register`;
const LOGIN_PATH = `${API_PREFIX}/auth/login`;
const ME_PATH = `${API_PREFIX}/auth/me`;

const CREDENTIALS = {
  email: 'jane@example.com',
  password: 'a-strong-password',
  fullName: 'Jane Doe',
} as const;

interface UserBody {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: string;
}

interface AuthBody {
  readonly success: boolean;
  readonly data: {
    readonly accessToken: string;
    readonly user: UserBody;
  };
}

describe('auth endpoints (real database)', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = createTestApp();
    const isReachable = await pingDatabase(testApp.pool, { timeoutMs: 5_000 });
    if (!isReachable) {
      throw new Error('Test database is not reachable. Check TEST_DATABASE_URL in .env.');
    }
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });
  });

  beforeEach(async () => {
    await testApp.pool.query('TRUNCATE TABLE users CASCADE');
  });

  afterAll(async () => {
    await testApp.pool.end();
  });

  describe('POST /auth/register', () => {
    it('creates a customer and returns a token without the password hash', async () => {
      const response = await request(testApp.app).post(REGISTER_PATH).send(CREDENTIALS);

      expect(response.status).toBe(HTTP_STATUS.CREATED);
      const body = response.body as AuthBody;
      expect(body.success).toBe(true);
      expect(body.data.accessToken).toEqual(expect.any(String));
      expect(body.data.user).toMatchObject({
        email: CREDENTIALS.email,
        fullName: CREDENTIALS.fullName,
        role: 'customer',
      });
      expect(JSON.stringify(response.body)).not.toMatch(/password/i);
    });

    it('stores a hash, never the plain password', async () => {
      await request(testApp.app).post(REGISTER_PATH).send(CREDENTIALS);

      const { rows } = await testApp.pool.query<{ password_hash: string }>(
        'SELECT password_hash FROM users',
      );

      expect(rows).toHaveLength(1);
      expect(rows[0]?.password_hash).not.toBe(CREDENTIALS.password);
      expect(rows[0]?.password_hash.startsWith('scrypt$')).toBe(true);
    });

    it('ignores a client-supplied role', async () => {
      const response = await request(testApp.app)
        .post(REGISTER_PATH)
        .send({ ...CREDENTIALS, role: 'admin' });

      expect((response.body as AuthBody).data.user).toMatchObject({ role: 'customer' });
    });

    it('treats emails case-insensitively -> 409 on duplicate', async () => {
      await request(testApp.app).post(REGISTER_PATH).send(CREDENTIALS);

      const response = await request(testApp.app)
        .post(REGISTER_PATH)
        .send({ ...CREDENTIALS, email: 'JANE@EXAMPLE.COM' });

      expect(response.status).toBe(HTTP_STATUS.CONFLICT);
      expect(response.body).toMatchObject({ error: { code: ERROR_CODES.EMAIL_ALREADY_EXISTS } });
    });

    it('rejects invalid input with 400 and field details', async () => {
      const response = await request(testApp.app)
        .post(REGISTER_PATH)
        .send({ email: 'nope', password: 'short', fullName: '' });

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(response.body).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } });
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await request(testApp.app).post(REGISTER_PATH).send(CREDENTIALS);
    });

    it('returns a token for valid credentials (email is case-insensitive)', async () => {
      const response = await request(testApp.app)
        .post(LOGIN_PATH)
        .send({ email: 'Jane@Example.com', password: CREDENTIALS.password });

      expect(response.status).toBe(HTTP_STATUS.OK);
      expect((response.body as AuthBody).data.accessToken).toEqual(expect.any(String));
    });

    it.each([
      ['wrong password', { email: CREDENTIALS.email, password: 'wrong-password' }],
      ['unknown email', { email: 'ghost@example.com', password: CREDENTIALS.password }],
    ])('rejects %s with an identical 401', async (_label, body) => {
      const response = await request(testApp.app).post(LOGIN_PATH).send(body);

      expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
      expect(response.body).toMatchObject({ error: { code: ERROR_CODES.INVALID_CREDENTIALS } });
    });
  });

  describe('GET /auth/me', () => {
    it('returns the profile for a valid token', async () => {
      const registered = await request(testApp.app).post(REGISTER_PATH).send(CREDENTIALS);
      const { accessToken, user } = (registered.body as AuthBody).data;

      const response = await request(testApp.app)
        .get(ME_PATH)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(HTTP_STATUS.OK);
      expect(response.body).toMatchObject({ data: { user: { id: user.id } } });
    });

    it('rejects a missing token with 401', async () => {
      const response = await request(testApp.app).get(ME_PATH);

      expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    });

    it('rejects a token whose user was deleted with 401', async () => {
      const registered = await request(testApp.app).post(REGISTER_PATH).send(CREDENTIALS);
      await testApp.pool.query('TRUNCATE TABLE users CASCADE');

      const response = await request(testApp.app)
        .get(ME_PATH)
        .set('Authorization', `Bearer ${(registered.body as AuthBody).data.accessToken}`);

      expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    });
  });
});
