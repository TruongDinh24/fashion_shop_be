import { and, asc, desc, eq, gte, ilike, like, lte, or, type SQL } from 'drizzle-orm';
import { LIKE_ESCAPE } from '../../constants/admin-products.constants.js';
import type { AdminOrderSort } from '../../constants/orders.constants.js';
import { orders, users } from '../../db/schema/index.js';
import type { AdminOrderListParams } from '../orders/orders.types.js';

/** Orderings of the admin list; the id breaks ties so paging is stable. */
export const ADMIN_ORDER_ORDER_BY: Readonly<Record<AdminOrderSort, readonly SQL[]>> = Object.freeze(
  {
    newest: [desc(orders.createdAt), desc(orders.id)],
    oldest: [asc(orders.createdAt), asc(orders.id)],
    total_desc: [desc(orders.total), desc(orders.createdAt), desc(orders.id)],
    total_asc: [asc(orders.total), desc(orders.createdAt), desc(orders.id)],
  },
);

/**
 * Case-insensitive substring of the order code or the customer email, or substring of the
 * phone. `%` and `_` in the text are matched literally. Needs the `users` join.
 */
function matchesText(search: string): SQL | undefined {
  const escaped = search.replace(LIKE_ESCAPE.SPECIAL_CHARACTERS, LIKE_ESCAPE.REPLACEMENT);
  const pattern = `${LIKE_ESCAPE.WILDCARD}${escaped}${LIKE_ESCAPE.WILDCARD}`;
  return or(ilike(orders.code, pattern), like(orders.phone, pattern), ilike(users.email, pattern));
}

export function buildAdminOrderConditions(params: AdminOrderListParams): SQL | undefined {
  return and(
    params.status === undefined ? undefined : eq(orders.status, params.status),
    params.from === undefined ? undefined : gte(orders.createdAt, params.from),
    params.to === undefined ? undefined : lte(orders.createdAt, params.to),
    params.search === undefined ? undefined : matchesText(params.search),
  );
}
