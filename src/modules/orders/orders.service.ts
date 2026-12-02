import { PAGINATION } from '../../constants/catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ORDER_MESSAGES } from '../../constants/orders.constants.js';
import { InternalError, NotFoundError } from '../../lib/errors/http-errors.js';
import type { ListOrdersQuery, PlaceOrderInput } from './orders.schemas.js';
import type {
  AdminOrderDetail,
  OrderDetail,
  OrderListItem,
  OrdersRepository,
  PagedResult,
} from './orders.types.js';

export interface PlacedOrder {
  readonly order: OrderDetail;
  /** `false` when the clientRequestId was already used and the earlier order is returned. */
  readonly created: boolean;
}

export interface OrdersService {
  place(userId: string, input: PlaceOrderInput): Promise<PlacedOrder>;
  listMine(userId: string, query: ListOrdersQuery): Promise<PagedResult<OrderListItem>>;
  getMine(userId: string, code: string): Promise<OrderDetail>;
}

export interface OrdersServiceDependencies {
  readonly orders: OrdersRepository;
}

export function orderNotFound(): NotFoundError {
  return new NotFoundError({
    code: ERROR_CODES.ORDER_NOT_FOUND,
    message: ORDER_MESSAGES.ORDER_NOT_FOUND,
  });
}

/** The customer view: the admin-only customer block is left out. */
function toCustomerView({ customer: _customer, ...order }: AdminOrderDetail): OrderDetail {
  return Object.freeze(order);
}

export function toPagedResult<TItem>(
  items: readonly TItem[],
  total: number,
  page: number,
  limit: number,
): PagedResult<TItem> {
  return Object.freeze({
    items,
    pagination: Object.freeze({ page, limit, total, totalPages: Math.ceil(total / limit) }),
  });
}

export function offsetOf(page: number, limit: number): number {
  return (page - PAGINATION.FIRST_PAGE) * limit;
}

export function createOrdersService(deps: OrdersServiceDependencies): OrdersService {
  const { orders } = deps;

  const service: OrdersService = {
    async place(userId, input) {
      const { code, created } = await orders.checkout({ ...input, userId });
      const order = await orders.findDetail(code, userId);
      if (order === undefined) {
        // The order was just committed (or found) for this user: anything else is a bug.
        throw new InternalError();
      }
      return Object.freeze({ order: toCustomerView(order), created });
    },

    async listMine(userId, query) {
      const { page, limit, status } = query;
      const { items, total } = await orders.listForCustomer({
        userId,
        status,
        limit,
        offset: offsetOf(page, limit),
      });
      return toPagedResult(items, total, page, limit);
    },

    async getMine(userId, code) {
      const order = await orders.findDetail(code, userId);
      if (order === undefined) {
        throw orderNotFound();
      }
      return toCustomerView(order);
    },
  };

  return Object.freeze(service);
}
