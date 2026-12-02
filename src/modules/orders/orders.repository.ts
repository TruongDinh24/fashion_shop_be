import type { Database } from '../../db/client.js';
import { createCheckout } from './orders.checkout.repository.js';
import { createOrderCodeGenerator, type OrderCodeGenerator } from './orders.code.js';
import { findOrderDetail, listCustomerOrders } from './orders.read.repository.js';
import type { OrdersRepository } from './orders.types.js';

export interface OrdersRepositoryDependencies {
  readonly db: Database;
  /** Defaults to the crypto-random generator. */
  readonly generateCode?: OrderCodeGenerator;
}

export function createOrdersRepository(deps: OrdersRepositoryDependencies): OrdersRepository {
  const { db } = deps;
  const { checkout } = createCheckout({
    db,
    generateCode: deps.generateCode ?? createOrderCodeGenerator(),
  });

  const repository: OrdersRepository = {
    checkout,
    listForCustomer: (params) => listCustomerOrders(db, params),
    findDetail: (code, userId) => findOrderDetail(db, code, userId),
  };
  return Object.freeze(repository);
}
