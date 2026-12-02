import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { CATALOG_SEARCH } from '../constants/catalog.constants.js';

const UNACCENT = sql.raw(CATALOG_SEARCH.UNACCENT_FUNCTION);

/**
 * Case- and accent-insensitive form of a name: `lower(immutable_unaccent(name))`, so "Aeroflex",
 * "AEROFLEX" and "Aéroflex" fold to the same value. Used both by the unique name indexes (schema)
 * and by the duplicate-name checks, so the two always agree. Accents are stripped before
 * lower-casing so the result does not depend on the database locale.
 */
export function foldedName(value: SQLWrapper | string): SQL {
  return sql`lower(${UNACCENT}(${value}))`;
}
