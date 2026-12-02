import type { AdminOrderSort, OrderStatus } from '../../constants/orders.constants.js';
import type { Database } from '../../db/client.js';

/** The query-builder surface shared by `Database` and a transaction handle. */
export type Queryable = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

export interface RequestedLine {
  readonly sku: string;
  readonly quantity: number;
}

export interface ShippingAddress {
  readonly recipientName: string;
  readonly phone: string;
  readonly addressLine: string;
  readonly ward: string;
  readonly district: string;
  readonly province: string;
}

/** What the checkout needs; prices and totals are never taken from the client. */
export interface CheckoutInput {
  readonly userId: string;
  readonly items: readonly RequestedLine[];
  readonly shipping: ShippingAddress;
  readonly note: string | null;
  readonly clientRequestId: string | null;
}

/** `created: false` when the clientRequestId was already used: the earlier order is returned. */
export interface CheckoutOutcome {
  readonly code: string;
  readonly created: boolean;
}

export interface OrderItemView {
  readonly sku: string;
  /** `null` once the product was deleted (the snapshot below stays). */
  readonly productId: string | null;
  readonly productName: string;
  readonly productSlug: string;
  readonly size: string;
  readonly colorCode: string;
  readonly colorLabel: string;
  readonly imageUrl: string | null;
  readonly unitPrice: number;
  readonly quantity: number;
  readonly lineTotal: number;
}

export interface OrderDetail {
  readonly code: string;
  readonly status: OrderStatus;
  readonly currency: string;
  readonly subtotal: number;
  readonly shippingFee: number;
  readonly total: number;
  /** Number of units (sum of the line quantities). */
  readonly itemCount: number;
  readonly shipping: ShippingAddress;
  readonly note: string | null;
  readonly items: readonly OrderItemView[];
  readonly cancelledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OrderCustomer {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
}

export interface AdminOrderDetail extends OrderDetail {
  readonly customer: OrderCustomer;
}

export interface OrderListItem {
  readonly code: string;
  readonly status: OrderStatus;
  readonly currency: string;
  readonly total: number;
  /** Number of units (sum of the line quantities). */
  readonly itemCount: number;
  /** Image of the first line (by sku), `null` when it has none. */
  readonly thumbnail: string | null;
  readonly createdAt: Date;
}

export interface AdminOrderListItem extends OrderListItem {
  readonly recipientName: string;
  readonly phone: string;
  readonly customer: OrderCustomer;
}

export interface Pagination {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly totalPages: number;
}

export interface Page<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

export interface PagedResult<TItem> {
  readonly items: readonly TItem[];
  readonly pagination: Pagination;
}

export interface CustomerOrderListParams {
  readonly userId: string;
  readonly status?: OrderStatus | undefined;
  readonly limit: number;
  readonly offset: number;
}

export interface AdminOrderListParams {
  readonly status?: OrderStatus | undefined;
  /** Substring of the order code, the phone number or the customer email. */
  readonly search?: string | undefined;
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
  readonly sort: AdminOrderSort;
  readonly limit: number;
  readonly offset: number;
}

export interface OrdersRepository {
  /**
   * Lock, check and decrement stock, then insert the order and its lines, in one transaction.
   * @throws UnprocessableEntityError ORDER_ITEM_UNAVAILABLE / ORDER_CURRENCY_MISMATCH
   * @throws ConflictError INSUFFICIENT_STOCK
   */
  checkout(input: CheckoutInput): Promise<CheckoutOutcome>;
  listForCustomer(params: CustomerOrderListParams): Promise<Page<OrderListItem>>;
  /** The order with that code, restricted to `userId` when given. */
  findDetail(code: string, userId?: string): Promise<AdminOrderDetail | undefined>;
}

export interface AdminOrdersRepository {
  list(params: AdminOrderListParams): Promise<Page<AdminOrderListItem>>;
  findDetail(code: string): Promise<AdminOrderDetail | undefined>;
  /**
   * Apply a status change (restocking on cancel) in one transaction.
   * @returns `false` when no order has that code
   * @throws ConflictError ORDER_STATUS_TRANSITION_INVALID
   */
  changeStatus(code: string, status: OrderStatus): Promise<boolean>;
}
