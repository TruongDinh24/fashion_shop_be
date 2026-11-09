import type { UserRole } from '../../constants/auth.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { ConflictError, UnauthorizedError } from '../../lib/errors/http-errors.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { hashPassword, verifyAgainstDummyHash, verifyPassword } from './password.js';
import type { TokenService } from './token.js';
import type { UserRecord, UsersRepository } from './users.repository.js';

/** User shape that is safe to send to clients (no password hash). */
export interface PublicUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: UserRole;
  readonly createdAt: Date;
}

export interface AuthResult {
  readonly user: PublicUser;
  readonly accessToken: string;
}

export interface AuthService {
  register(input: RegisterInput): Promise<AuthResult>;
  login(input: LoginInput): Promise<AuthResult>;
  getProfile(userId: string): Promise<PublicUser>;
}

export interface AuthServiceDependencies {
  readonly users: UsersRepository;
  readonly tokens: Pick<TokenService, 'sign'>;
}

function toPublicUser(record: UserRecord): PublicUser {
  return Object.freeze({
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    role: record.role,
    createdAt: record.createdAt,
  });
}

/** One error for both "unknown email" and "wrong password" (no account enumeration). */
function invalidCredentials(): UnauthorizedError {
  return new UnauthorizedError({
    code: ERROR_CODES.INVALID_CREDENTIALS,
    message: ERROR_MESSAGES.INVALID_CREDENTIALS,
  });
}

export function createAuthService(deps: AuthServiceDependencies): AuthService {
  const { users, tokens } = deps;

  async function issueResult(record: UserRecord): Promise<AuthResult> {
    const accessToken = await tokens.sign({ userId: record.id, role: record.role });
    return Object.freeze({ user: toPublicUser(record), accessToken });
  }

  const service: AuthService = {
    async register(input) {
      if ((await users.findByEmail(input.email)) !== undefined) {
        throw new ConflictError({
          code: ERROR_CODES.EMAIL_ALREADY_EXISTS,
          message: ERROR_MESSAGES.EMAIL_ALREADY_EXISTS,
        });
      }

      // A concurrent duplicate that slips past the check above is stopped by
      // the UNIQUE constraint; the repository maps it to the same 409.
      const record = await users.create({
        email: input.email,
        passwordHash: await hashPassword(input.password),
        fullName: input.fullName,
      });
      return issueResult(record);
    },

    async login(input) {
      const record = await users.findByEmail(input.email);
      if (record === undefined) {
        await verifyAgainstDummyHash(input.password);
        throw invalidCredentials();
      }
      if (!(await verifyPassword(input.password, record.passwordHash))) {
        throw invalidCredentials();
      }
      return issueResult(record);
    },

    async getProfile(userId) {
      const record = await users.findById(userId);
      if (record === undefined) {
        // Token is valid but the account is gone.
        throw new UnauthorizedError({
          code: ERROR_CODES.INVALID_TOKEN,
          message: ERROR_MESSAGES.INVALID_TOKEN,
        });
      }
      return toPublicUser(record);
    },
  };

  return Object.freeze(service);
}
