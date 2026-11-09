import { PAGINATION, type Locale } from '../../constants/catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { NotFoundError } from '../../lib/errors/http-errors.js';
import type {
  ListProductsQuery,
  ProductDetail,
  ProductListResult,
  ProductsRepository,
} from './products.types.js';

export interface ProductsService {
  list(query: ListProductsQuery): Promise<ProductListResult>;
  getBySlug(slug: string, locale: Locale): Promise<ProductDetail>;
}

export interface ProductsServiceDependencies {
  readonly products: ProductsRepository;
}

export function createProductsService(deps: ProductsServiceDependencies): ProductsService {
  const { products } = deps;

  const service: ProductsService = {
    async list(query) {
      const { page, limit, ...rest } = query;
      const offset = (page - PAGINATION.FIRST_PAGE) * limit;

      const { items, total } = await products.list({ ...rest, limit, offset });

      return Object.freeze({
        items,
        pagination: Object.freeze({ page, limit, total, totalPages: Math.ceil(total / limit) }),
      });
    },

    async getBySlug(slug, locale) {
      const product = await products.findBySlug(slug, locale);
      if (product === undefined) {
        throw new NotFoundError({
          code: ERROR_CODES.PRODUCT_NOT_FOUND,
          message: ERROR_MESSAGES.PRODUCT_NOT_FOUND,
        });
      }
      return product;
    },
  };

  return Object.freeze(service);
}
