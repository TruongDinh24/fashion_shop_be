import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import {
  DUMMY_PASSWORD,
  PASSWORD_HASH_FORMAT,
  SCRYPT_PARAMS,
} from '../../constants/auth.constants.js';

const { SCHEME, SEPARATOR, ENCODING, PART_COUNT } = PASSWORD_HASH_FORMAT;

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => {
      if (error === null) {
        resolve(key);
      } else {
        reject(error);
      }
    });
  });
}

/**
 * Hash a password with scrypt and a random salt.
 * Output: `scrypt$cost$blockSize$parallelization$salt$hash` (base64 parts), so
 * parameters can be raised later without invalidating stored hashes.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SCRYPT_PARAMS.SALT_LENGTH);
  const key = await deriveKey(password, salt, SCRYPT_PARAMS.KEY_LENGTH, {
    N: SCRYPT_PARAMS.COST,
    r: SCRYPT_PARAMS.BLOCK_SIZE,
    p: SCRYPT_PARAMS.PARALLELIZATION,
    maxmem: SCRYPT_PARAMS.MAX_MEMORY,
  });

  return [
    SCHEME,
    SCRYPT_PARAMS.COST,
    SCRYPT_PARAMS.BLOCK_SIZE,
    SCRYPT_PARAMS.PARALLELIZATION,
    salt.toString(ENCODING),
    key.toString(ENCODING),
  ].join(SEPARATOR);
}

/**
 * Constant-time check of a password against a stored hash.
 * Returns false (never throws) for malformed or unsupported hashes.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(SEPARATOR);
  if (parts.length !== PART_COUNT || parts[0] !== SCHEME) {
    return false;
  }

  const [, cost, blockSize, parallelization, saltPart, hashPart] = parts;
  const parameters = [cost, blockSize, parallelization].map(Number);
  if (!parameters.every((value) => Number.isSafeInteger(value) && value > 0)) {
    return false;
  }

  const salt = Buffer.from(saltPart ?? '', ENCODING);
  const expected = Buffer.from(hashPart ?? '', ENCODING);
  if (salt.length === 0 || expected.length === 0) {
    return false;
  }

  try {
    const [N, r, p] = parameters as [number, number, number];
    const actual = await deriveKey(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_PARAMS.MAX_MEMORY,
    });
    return timingSafeEqual(actual, expected);
  } catch {
    // Invalid scrypt parameters (e.g. cost not a power of two).
    return false;
  }
}

const dummyHashCache: { promise?: Promise<string> } = {};

/** Computed on first use (not at import) and then reused. */
function getDummyHash(): Promise<string> {
  dummyHashCache.promise ??= hashPassword(DUMMY_PASSWORD);
  return dummyHashCache.promise;
}

/**
 * Burn the same CPU time as a real verification, then answer false.
 * Used when the email is unknown so response time does not reveal it.
 */
export async function verifyAgainstDummyHash(password: string): Promise<false> {
  await verifyPassword(password, await getDummyHash());
  return false;
}
