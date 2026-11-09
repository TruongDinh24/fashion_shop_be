import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import * as schema from './schema/index.js';

export type DatabaseSchema = typeof schema;
export type Database = NodePgDatabase<DatabaseSchema> & { readonly $client: Pool };

/** Create a typed Drizzle instance on top of an existing pg pool. */
export function createDatabase(pool: Pool): Database {
  return drizzle({ client: pool, schema });
}
