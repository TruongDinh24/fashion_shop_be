import type { Database } from '../../db/client.js';
import { productVariants } from '../../db/schema/index.js';
import type { SizesRepository } from './admin-catalog-options.service.js';

export function createSizesRepository(db: Database): SizesRepository {
  return Object.freeze({
    async listSizes() {
      const rows = await db.selectDistinct({ size: productVariants.size }).from(productVariants);
      return rows.map((row) => row.size);
    },
  });
}
