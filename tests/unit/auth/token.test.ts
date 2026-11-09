import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { JWT_ALGORITHM, ROLE_CLAIM } from '../../../src/constants/auth.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { UnauthorizedError } from '../../../src/lib/errors/http-errors.js';
import { createTokenService } from '../../../src/modules/auth/token.js';
import { TEST_JWT_SECRET } from '../../helpers/test-app.js';

const USER_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d1111';
const options = { secret: TEST_JWT_SECRET, expiresIn: '1h' } as const;

const encode = (secret: string): Uint8Array => new TextEncoder().encode(secret);

async function forgeToken(secret: string, expiresAt: number | string): Promise<string> {
  return new SignJWT({ [ROLE_CLAIM]: 'customer' })
    .setProtectedHeader({ alg: JWT_ALGORITHM })
    .setSubject(USER_ID)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(encode(secret));
}

describe('token service', () => {
  it('round-trips subject and role', async () => {
    const tokens = createTokenService(options);

    const token = await tokens.sign({ userId: USER_ID, role: 'admin' });

    await expect(tokens.verify(token)).resolves.toEqual({ userId: USER_ID, role: 'admin' });
  });

  it('rejects garbage', async () => {
    const tokens = createTokenService(options);

    await expect(tokens.verify('not-a-jwt')).rejects.toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.INVALID_TOKEN,
    });
  });

  it('rejects a token signed with another secret', async () => {
    const tokens = createTokenService(options);
    const forged = await forgeToken('another-secret-that-is-at-least-32-chars', '1h');

    await expect(tokens.verify(forged)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('rejects an expired token', async () => {
    const tokens = createTokenService(options);
    const expired = await forgeToken(TEST_JWT_SECRET, Math.floor(Date.now() / 1000) - 60);

    await expect(tokens.verify(expired)).rejects.toMatchObject({ code: ERROR_CODES.INVALID_TOKEN });
  });

  it('rejects a token with an unknown role claim', async () => {
    const tokens = createTokenService(options);
    const token = await new SignJWT({ [ROLE_CLAIM]: 'superuser' })
      .setProtectedHeader({ alg: JWT_ALGORITHM })
      .setSubject(USER_ID)
      .setExpirationTime('1h')
      .sign(encode(TEST_JWT_SECRET));

    await expect(tokens.verify(token)).rejects.toMatchObject({ code: ERROR_CODES.INVALID_TOKEN });
  });

  it('rejects an unsigned (alg=none) token', async () => {
    const tokens = createTokenService(options);
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: USER_ID, [ROLE_CLAIM]: 'admin', exp: 4_102_444_800 }),
    ).toString('base64url');

    await expect(tokens.verify(`${header}.${payload}.`)).rejects.toMatchObject({
      code: ERROR_CODES.INVALID_TOKEN,
    });
  });
});
