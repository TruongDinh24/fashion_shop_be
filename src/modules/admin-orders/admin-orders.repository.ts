import { and, count, eq, inArray } from 'drizzle-orm';
import { CANCELLED_ORDER_STATUS, type OrderStatus } from '../../constants/orders.constants.js';
import type { Database } from '../../db/client.js';
import { orders, users } from '../../db/schema/index.js';
import { InternalError } from '../../lib/errors/http-errors.js';
import {
  findOrderDetail,
  loadOrderSummaries,
  summaryOf,
} from '../orders/orders.read.repository.js';
import { assertTransition, statusesLeadingTo, transitionError } from '../orders/orders.status.js';
import { restoreStock } from '../orders/orders.stock.js';
import type {
  AdminOrderListItem,
  AdminOrderListParams,
  AdminOrdersRepository,
  Page,
  Queryable,
} from '../orders/orders.types.js';
import { ADMIN_ORDER_ORDER_BY, buildAdminOrderConditions } from './admin-orders.filters.js';

async function readStatus(tx: Queryable, code: string): Promise<OrderStatus | undefined> {
  const [row] = await tx
    .select({ status: orders.status })
    .from(orders)
    .where(eq(orders.code, code))
    .limit(1);
  return row?.status;
}

/**
 * Change the status of one order in a single transaction. The UPDATE only matches while the
 * order is still in a status that may lead to `to`, so of two concurrent cancels exactly one
 * updates the row (the other waits for its lock, re-checks and fails with 409): stock is
 * restored once.
 */
async function changeStatus(db: Database, code: string, to: OrderStatus): Promise<boolean> {
  return db.transaction(async (tx) => {
    const from = await readStatus(tx, code);
    if (from === undefined) {
      return false;
    }
    assertTransition(from, to);

    const now = new Date();
    const updated = await tx
      .update(orders)
      .set({
        status: to,
        updatedAt: now,
        ...(to === CANCELLED_ORDER_STATUS ? { cancelledAt: now } : {}),
      })
      .where(and(eq(orders.code, code), inArray(orders.status, [...statusesLeadingTo(to)])))
      .returning({ id: orders.id });
    const [row] = updated;
    if (row === undefined) {
      // Changed by someone else in between: report the transition from its current status.
      const current = await readStatus(tx, code);
      throw current === undefined ? new InternalError() : transitionError(current, to);
    }

    if (to === CANCELLED_ORDER_STATUS) {
      await restoreStock(tx, row.id);
    }
    return true;
  });
}

async function list(db: Database, params: AdminOrderListParams): Promise<Page<AdminOrderListItem>> {
  const conditions = buildAdminOrderConditions(params);
  const [rows, [totals]] = await Promise.all([
    db
      .select({
        id: orders.id,
        code: orders.code,
        status: orders.status,
        currency: orders.currency,
        total: orders.total,
        recipientName: orders.recipientName,
        phone: orders.phone,
        createdAt: orders.createdAt,
        customerId: users.id,
        customerEmail: users.email,
        customerName: users.fullName,
      })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(conditions)
      .orderBy(...ADMIN_ORDER_ORDER_BY[params.sort])
      .limit(params.limit)
      .offset(params.offset),
    db
      .select({ total: count() })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(conditions),
  ]);

  const summaries = await loadOrderSummaries(
    db,
    rows.map((row) => row.id),
  );
  return {
    items: rows.map(({ id, customerId, customerEmail, customerName, ...row }): AdminOrderListItem =>
      Object.freeze({
        ...row,
        ...summaryOf(summaries, id),
        customer: Object.freeze({ id: customerId, email: customerEmail, fullName: customerName }),
      }),
    ),
    total: totals?.total ?? 0,
  };
}

export function createAdminOrdersRepository(db: Database): AdminOrdersRepository {
  const repository: AdminOrdersRepository = {
    list: (params) => list(db, params),
    findDetail: (code) => findOrderDetail(db, code),
    changeStatus: (code, status) => changeStatus(db, code, status),
  };
  return Object.freeze(repository);
}
