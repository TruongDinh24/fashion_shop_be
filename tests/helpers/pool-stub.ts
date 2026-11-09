import type { Pool, QueryResult } from 'pg';

/** A successful empty result for `SELECT 1`-style stubs. */
export const OK_QUERY_RESULT: QueryResult = {
  command: 'SELECT',
  rowCount: 1,
  oid: 0,
  rows: [],
  fields: [],
};

/**
 * Shadow `pool.query` with a stub on the instance (pg's overloaded `query`
 * signature does not play well with vi.spyOn typing). Returns a restore fn
 * that removes the shadow so the prototype method is used again.
 */
export function stubPoolQuery(pool: Pool, impl: () => Promise<QueryResult>): () => void {
  Object.defineProperty(pool, 'query', { value: impl, configurable: true, writable: true });
  return () => {
    Reflect.deleteProperty(pool, 'query');
  };
}
