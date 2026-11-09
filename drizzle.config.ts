import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

/**
 * drizzle-kit configuration.
 * `npm run db:generate` diffs src/db/schema against the last snapshot and
 * writes SQL migrations to src/db/migrations (commit them).
 * Paths mirror DB_PATHS in src/constants/app.constants.ts; they are inlined
 * because drizzle-kit loads this file with its own CJS loader.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './src/db/migrations',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
  strict: true,
  verbose: true,
});
