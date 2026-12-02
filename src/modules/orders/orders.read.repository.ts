import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { orderItems, orders, users } from '../../db/schema/index.js';
import type {
  AdminOrderDetail,
  CustomerOrderListParams,
  OrderItemView,
  OrderListItem,
  Page,
} from './orders.types.js';

/** Per-order aggregates shown in the lists. */
export interface OrderSummary {
  readonly itemCount: number;
  readonly thumbnail: string | null;
}

const NO_SUMMARY: OrderSummary = Object.freeze({ itemCount: 0, thumbnail: null });

/**
 * Unit counts and first-line images of a page of orders: two grouped queries over the page's
 * ids (not correlated sub-selects, which Drizzle renders unqualified in single-table queries).
 */
export async function loadOrderSummaries(
  db: Database,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, OrderSummary>> {
  if (orderIds.length === 0) {
    return new Map();
  }
  const ids = [...orderIds];
  const [counts, firstLines] = await Promise.all([
    db
      .select({
        orderId: orderItems.orderId,
        itemCount: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`.mapWith(Number),
      })
      .from(orderItems)
      .where(inArray(orderItems.orderId, ids))
      .groupBy(orderItems.orderId),
    db
      .selectDistinctOn([orderItems.orderId], {
        orderId: orderItems.orderId,
        imageUrl: orderItems.imageUrl,
      })
      .from(orderItems)
      .where(inArray(orderItems.orderId, ids))
      .orderBy(asc(orderItems.orderId), asc(orderItems.sku), asc(orderItems.id)),
  ]);

  const images = new Map(firstLines.map((line) => [line.orderId, line.imageUrl]));
  return new Map(
    counts.map((row): [string, OrderSummary] => [
      row.orderId,
      Object.freeze({ itemCount: row.itemCount, thumbnail: images.get(row.orderId) ?? null }),
    ]),
  );
}

export function summaryOf(
  summaries: ReadonlyMap<string, OrderSummary>,
  orderId: string,
): OrderSummary {
  return summaries.get(orderId) ?? NO_SUMMARY;
}

/** One page of a customer's own orders, newest first. */
export async function listCustomerOrders(
  db: Database,
  params: CustomerOrderListParams,
): Promise<Page<OrderListItem>> {
  const conditions = and(
    eq(orders.userId, params.userId),
    params.status === undefined ? undefined : eq(orders.status, params.status),
  );
  const [rows, [totals]] = await Promise.all([
    db
      .select({
        id: orders.id,
        code: orders.code,
        status: orders.status,
        currency: orders.currency,
        total: orders.total,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(conditions)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(params.limit)
      .offset(params.offset),
    db.select({ total: count() }).from(orders).where(conditions),
  ]);

  const summaries = await loadOrderSummaries(
    db,
    rows.map((row) => row.id),
  );
  return {
    items: rows.map(({ id, ...row }): OrderListItem =>
      Object.freeze({ ...row, ...summaryOf(summaries, id) }),
    ),
    total: totals?.total ?? 0,
  };
}

async function loadItems(db: Database, orderId: string): Promise<readonly OrderItemView[]> {
  const rows = await db
    .select({
      sku: orderItems.sku,
      productId: orderItems.productId,
      productName: orderItems.productName,
      productSlug: orderItems.productSlug,
      size: orderItems.size,
      colorCode: orderItems.colorCode,
      colorLabel: orderItems.colorLabel,
      imageUrl: orderItems.imageUrl,
      unitPrice: orderItems.unitPrice,
      quantity: orderItems.quantity,
      lineTotal: orderItems.lineTotal,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.sku), asc(orderItems.id));
  return rows.map((row): OrderItemView => Object.freeze({ ...row }));
}

/**
 * The order with that code (and owner, when `userId` is given) with its lines and customer.
 * Someone else's order is reported exactly like a missing one.
 */
export async function findOrderDetail(
  db: Database,
  code: string,
  userId?: string,
): Promise<AdminOrderDetail | undefined> {
  const [row] = await db
    .select({
      order: orders,
      customerId: users.id,
      customerEmail: users.email,
      customerName: users.fullName,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(and(eq(orders.code, code), userId === undefined ? undefined : eq(orders.userId, userId)))
    .limit(1);
  if (row === undefined) {
    return undefined;
  }

  const { order } = row;
  const items = await loadItems(db, order.id);
  const detail: AdminOrderDetail = Object.freeze({
    code: order.code,
    status: order.status,
    currency: order.currency,
    subtotal: order.subtotal,
    shippingFee: order.shippingFee,
    total: order.total,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    shipping: Object.freeze({
      recipientName: order.recipientName,
      phone: order.phone,
      addressLine: order.addressLine,
      ward: order.ward,
      district: order.district,
      province: order.province,
    }),
    note: order.note,
    items,
    cancelledAt: order.cancelledAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    customer: Object.freeze({
      id: row.customerId,
      email: row.customerEmail,
      fullName: row.customerName,
    }),
  });
  return detail;
}
