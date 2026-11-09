import type { Database } from '../../db/client.js';
import { createAdminProductsReader } from './admin-products.read.repository.js';
import type { AdminProductsRepository } from './admin-products.types.js';
import { createAdminProductsWriter } from './admin-products.write.repository.js';

/** Admin product storage: reads (list/detail) and transactional writes (create/update/archive). */
export function createAdminProductsRepository(db: Database): AdminProductsRepository {
  return Object.freeze({
    ...createAdminProductsReader(db),
    ...createAdminProductsWriter(db),
  });
}
