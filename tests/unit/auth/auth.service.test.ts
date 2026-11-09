import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_USER_ROLE } from '../../../src/constants/auth.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { ConflictError, UnauthorizedError } from '../../../src/lib/errors/http-errors.js';
import { createAuthService, type AuthService } from '../../../src/modules/auth/auth.service.js';
import { verifyPassword } from '../../../src/modules/auth/password.js';
import { createTokenService, type TokenService } from '../../../src/modules/auth/token.js';
import type {
  NewUser,
  UserRecord,
  UsersRepository,
} from '../../../src/modules/auth/users.repository.js';
import { TEST_JWT_SECRET } from '../../helpers/test-app.js';

const REGISTER_INPUT = {
  email: 'jane@example.com',
  password: 'a-strong-password',
  fullName: 'Jane Doe',
} as const;

function createInMemoryUsers(): UsersRepository & { readonly rows: UserRecord[] } {
  const rows: UserRecord[] = [];
  return {
    rows,
    findByEmail: (email) => Promise.resolve(rows.find((row) => row.email === email)),
    findById: (id) => Promise.resolve(rows.find((row) => row.id === id)),
    create: (input: NewUser) => {
      const now = new Date();
      const record: UserRecord = {
        id: randomUUID(),
        email: input.email,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        role: DEFAULT_USER_ROLE,
        createdAt: now,
        updatedAt: now,
      };
      rows.push(record);
      return Promise.resolve(record);
    },
  };
}

describe('auth service', () => {
  let users: ReturnType<typeof createInMemoryUsers>;
  let tokens: TokenService;
  let service: AuthService;

  beforeEach(() => {
    users = createInMemoryUsers();
    tokens = createTokenService({ secret: TEST_JWT_SECRET, expiresIn: '1h' });
    service = createAuthService({ users, tokens });
  });

  describe('register', () => {
    it('stores a hashed password and returns a public user plus token', async () => {
      const result = await service.register(REGISTER_INPUT);

      expect(result.user).toMatchObject({
        email: REGISTER_INPUT.email,
        fullName: REGISTER_INPUT.fullName,
        role: DEFAULT_USER_ROLE,
      });
      expect(result.user).not.toHaveProperty('passwordHash');
      await expect(tokens.verify(result.accessToken)).resolves.toEqual({
        userId: result.user.id,
        role: DEFAULT_USER_ROLE,
      });

      const [stored] = users.rows;
      expect(stored?.passwordHash).not.toBe(REGISTER_INPUT.password);
      await expect(
        verifyPassword(REGISTER_INPUT.password, stored?.passwordHash ?? ''),
      ).resolves.toBe(true);
    });

    it('rejects a duplicate email with 409 EMAIL_ALREADY_EXISTS', async () => {
      await service.register(REGISTER_INPUT);

      const attempt = service.register(REGISTER_INPUT);

      await expect(attempt).rejects.toBeInstanceOf(ConflictError);
      await expect(attempt).rejects.toMatchObject({ code: ERROR_CODES.EMAIL_ALREADY_EXISTS });
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      await service.register(REGISTER_INPUT);
    });

    it('returns a token for valid credentials', async () => {
      const result = await service.login({
        email: REGISTER_INPUT.email,
        password: REGISTER_INPUT.password,
      });

      expect(result.user.email).toBe(REGISTER_INPUT.email);
      await expect(tokens.verify(result.accessToken)).resolves.toMatchObject({
        userId: result.user.id,
      });
    });

    it('rejects a wrong password with 401 INVALID_CREDENTIALS', async () => {
      const attempt = service.login({ email: REGISTER_INPUT.email, password: 'wrong-password' });

      await expect(attempt).rejects.toBeInstanceOf(UnauthorizedError);
      await expect(attempt).rejects.toMatchObject({ code: ERROR_CODES.INVALID_CREDENTIALS });
    });

    it('answers an unknown email exactly like a wrong password', async () => {
      const capture = (error: UnauthorizedError): UnauthorizedError => error;
      const unknownEmail = await service
        .login({ email: 'ghost@example.com', password: 'whatever-123' })
        .catch(capture);
      const wrongPassword = await service
        .login({ email: REGISTER_INPUT.email, password: 'wrong-password' })
        .catch(capture);

      expect(unknownEmail).toBeInstanceOf(UnauthorizedError);
      expect(unknownEmail).toMatchObject({
        statusCode: (wrongPassword as UnauthorizedError).statusCode,
        code: (wrongPassword as UnauthorizedError).code,
        message: (wrongPassword as UnauthorizedError).message,
      });
    });
  });

  describe('getProfile', () => {
    it('returns the public user', async () => {
      const { user } = await service.register(REGISTER_INPUT);

      await expect(service.getProfile(user.id)).resolves.toEqual(user);
    });

    it('rejects when the user no longer exists', async () => {
      await expect(service.getProfile(randomUUID())).rejects.toMatchObject({
        statusCode: 401,
        code: ERROR_CODES.INVALID_TOKEN,
      });
    });
  });
});
