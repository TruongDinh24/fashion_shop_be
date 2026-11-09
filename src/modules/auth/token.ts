import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import {
  JWT_ALGORITHM,
  ROLE_CLAIM,
  USER_ROLES,
  type UserRole,
} from '../../constants/auth.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { UnauthorizedError } from '../../lib/errors/http-errors.js';

/** Identity carried inside an access token. */
export interface TokenPayload {
  readonly userId: string;
  readonly role: UserRole;
}

export interface TokenServiceOptions {
  readonly secret: string;
  /** jose duration string, e.g. "15m", "1h", "7d". */
  readonly expiresIn: string;
}

export interface TokenService {
  sign(payload: TokenPayload): Promise<string>;
  /** @throws UnauthorizedError (INVALID_TOKEN) for any bad, expired or forged token. */
  verify(token: string): Promise<TokenPayload>;
}

const claimsSchema = z.object({
  sub: z.string().min(1),
  [ROLE_CLAIM]: z.enum(USER_ROLES),
});

function invalidToken(): UnauthorizedError {
  return new UnauthorizedError({
    code: ERROR_CODES.INVALID_TOKEN,
    message: ERROR_MESSAGES.INVALID_TOKEN,
  });
}

export function createTokenService(options: TokenServiceOptions): TokenService {
  const key = new TextEncoder().encode(options.secret);

  const service: TokenService = {
    sign: (payload) =>
      new SignJWT({ [ROLE_CLAIM]: payload.role })
        .setProtectedHeader({ alg: JWT_ALGORITHM })
        .setSubject(payload.userId)
        .setIssuedAt()
        .setExpirationTime(options.expiresIn)
        .sign(key),

    verify: async (token) => {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: [JWT_ALGORITHM] });
        const claims = claimsSchema.parse(payload);
        return { userId: claims.sub, role: claims[ROLE_CLAIM] };
      } catch {
        throw invalidToken();
      }
    },
  };

  return Object.freeze(service);
}
