/** One `select key, count(*) ... group by key` row. */
export interface CountRow {
  readonly key: string | null;
  readonly total: number;
}

/**
 * The rows of a grouped count as a lookup by key (rows without a key are skipped).
 *
 * Usage counts are read with their own grouped query instead of a correlated sub-select:
 * Drizzle leaves table names out of the columns of a single-table query, so the inner and outer
 * `id` columns of such a sub-select would silently refer to the same table.
 */
export function toCountMap(rows: readonly CountRow[]): ReadonlyMap<string, number> {
  return new Map(rows.flatMap((row) => (row.key === null ? [] : [[row.key, row.total] as const])));
}
