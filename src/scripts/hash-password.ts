/**
 * Prints the scrypt hash of a password so an admin account can be created with plain SQL
 * (the API never creates admins). See README "Creating the first admin".
 *
 *   npm run admin:hash -- '<password>'
 *   echo '<password>' | npm run admin:hash        (keeps the password out of shell history)
 */
import { text } from 'node:stream/consumers';
import { ADMIN_HASH_SCRIPT } from '../constants/admin-products.constants.js';
import { AUTH_LIMITS } from '../constants/auth.constants.js';
import { EXIT_CODES } from '../constants/app.constants.js';
import { hashPassword } from '../modules/auth/password.js';

const ARGUMENTS_TO_SKIP = 2;
const TRAILING_NEWLINES = /[\r\n]+$/;

async function readPassword(): Promise<string | undefined> {
  const [argument] = process.argv.slice(ARGUMENTS_TO_SKIP);
  if (argument !== undefined) {
    return argument;
  }
  if (process.stdin.isTTY) {
    return undefined;
  }
  return (await text(process.stdin)).replace(TRAILING_NEWLINES, '');
}

async function main(): Promise<number> {
  const password = await readPassword();
  if (password === undefined) {
    process.stderr.write(`${ADMIN_HASH_SCRIPT.USAGE}\n`);
    return EXIT_CODES.FAILURE;
  }
  if (password.length < AUTH_LIMITS.PASSWORD_MIN || password.length > AUTH_LIMITS.PASSWORD_MAX) {
    process.stderr.write(`${ADMIN_HASH_SCRIPT.PASSWORD_LENGTH}\n`);
    return EXIT_CODES.FAILURE;
  }
  process.stdout.write(`${await hashPassword(password)}\n`);
  return EXIT_CODES.SUCCESS;
}

try {
  process.exitCode = await main();
} catch {
  process.stderr.write(`${ADMIN_HASH_SCRIPT.FAILED}\n`);
  process.exitCode = EXIT_CODES.FAILURE;
}
