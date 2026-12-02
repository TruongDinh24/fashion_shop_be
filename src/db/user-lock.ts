import { sql } from 'drizzle-orm';
import type { Database } from './client.js';

/**
 * Take a transaction-level advisory lock for one user and wait for it. Every writer of a user's
 * cart rows (cart endpoints and the checkout hook) takes it first, so those writers queue up
 * instead of interleaving. Released automatically at commit or rollback.
 *
 * Lock order: checkout already holds its variant row locks when it gets here, while cart
 * endpoints only read variants without locking them, so the two can never wait on each other.
 */
export async function lockUserCart(tx: Pick<Database, 'execute'>, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
}
