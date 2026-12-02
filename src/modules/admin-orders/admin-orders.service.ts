import type { OrderStatus } from '../../constants/orders.constants.js';
import { offsetOf, orderNotFound, toPagedResult } from '../orders/orders.service.js';
import type {
  AdminOrderDetail,
  AdminOrderListItem,
  AdminOrdersRepository,
  PagedResult,
} from '../orders/orders.types.js';
import type { ListAdminOrdersQuery } from './admin-orders.schemas.js';

export interface AdminOrdersService {
  list(query: ListAdminOrdersQuery): Promise<PagedResult<AdminOrderListItem>>;
  getByCode(code: string): Promise<AdminOrderDetail>;
  /** Apply a status change (cancel restores stock) and return the updated order. */
  changeStatus(code: string, status: OrderStatus): Promise<AdminOrderDetail>;
}

export interface AdminOrdersServiceDependencies {
  readonly orders: AdminOrdersRepository;
}

export function createAdminOrdersService(deps: AdminOrdersServiceDependencies): AdminOrdersService {
  const { orders } = deps;

  async function getByCode(code: string): Promise<AdminOrderDetail> {
    const order = await orders.findDetail(code);
    if (order === undefined) {
      throw orderNotFound();
    }
    return order;
  }

  const service: AdminOrdersService = {
    async list(query) {
      const { page, limit, ...filters } = query;
      const { items, total } = await orders.list({
        ...filters,
        limit,
        offset: offsetOf(page, limit),
      });
      return toPagedResult(items, total, page, limit);
    },

    getByCode,

    async changeStatus(code, status) {
      if (!(await orders.changeStatus(code, status))) {
        throw orderNotFound();
      }
      return getByCode(code);
    },
  };

  return Object.freeze(service);
}
