import { describe, expect, it } from 'vitest';
import { PASSWORD_HASH_FORMAT, SCRYPT_PARAMS } from '../../../src/constants/auth.constants.js';
import {
  hashPassword,
  verifyPassword,
  verifyAgainstDummyHash,
} from '../../../src/modules/auth/password.js';

const PASSWORD = 'correct-horse-battery';

describe('password hashing', () => {
  it('produces a self-describing scrypt hash', async () => {
    const hash = await hashPassword(PASSWORD);
    const parts = hash.split(PASSWORD_HASH_FORMAT.SEPARATOR);

    expect(parts).toHaveLength(PASSWORD_HASH_FORMAT.PART_COUNT);
    expect(parts[0]).toBe(PASSWORD_HASH_FORMAT.SCHEME);
    expect(parts[1]).toBe(String(SCRYPT_PARAMS.COST));
    expect(hash).not.toContain(PASSWORD);
  });

  it('salts every hash', async () => {
    const [first, second] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);

    expect(first).not.toBe(second);
  });

  it('verifies the correct password', async () => {
    const hash = await hashPassword(PASSWORD);

    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword(PASSWORD);

    await expect(verifyPassword('wrong-password', hash)).resolves.toBe(false);
  });

  it.each(['', 'plaintext', 'scrypt$1$2$3$4', 'bcrypt$a$b$c$d$e', 'scrypt$x$8$1$AAAA$AAAA'])(
    'rejects malformed stored hash %j without throwing',
    async (stored) => {
      await expect(verifyPassword(PASSWORD, stored)).resolves.toBe(false);
    },
  );

  it('verifyAgainstDummyHash always resolves false', async () => {
    await expect(verifyAgainstDummyHash(PASSWORD)).resolves.toBe(false);
  });
});
