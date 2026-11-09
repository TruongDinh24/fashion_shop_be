import { PAGINATION } from '../../constants/catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { InternalError, NotFoundError } from '../../lib/errors/http-errors.js';
import type {
  CreateProductInput,
  ListAdminProductsQuery,
  UpdateProductInput,
} from './admin-products.schemas.js';
import type {
  AdminProductDetail,
  AdminProductListResult,
  AdminProductsRepository,
} from './admin-products.types.js';

export interface AdminProductsService {
  list(query: ListAdminProductsQuery): Promise<AdminProductListResult>;
  getById(id: string): Promise<AdminProductDetail>;
  create(input: CreateProductInput): Promise<AdminProductDetail>;
  update(id: string, patch: UpdateProductInput): Promise<AdminProductDetail>;
  archive(id: string): Promise<AdminProductDetail>;
}

export interface AdminProductsServiceDependencies {
  readonly products: AdminProductsRepository;
}

function productNotFound(): NotFoundError {
  return new NotFoundError({
    code: ERROR_CODES.PRODUCT_NOT_FOUND,
    message: ERROR_MESSAGES.PRODUCT_NOT_FOUND,
  });
}

export function createAdminProductsService(
  deps: AdminProductsServiceDependencies,
): AdminProductsService {
  const { products } = deps;

  async function readBack(id: string): Promise<AdminProductDetail> {
    const product = await products.findById(id);
    if (product === undefined) {
      // The write just succeeded, so this is not a client error.
      throw new InternalError();
    }
    return product;
  }

  const service: AdminProductsService = {
    async list(query) {
      const { page, limit, ...rest } = query;
      const offset = (page - PAGINATION.FIRST_PAGE) * limit;

      const { items, total } = await products.list({ ...rest, limit, offset });

      return Object.freeze({
        items,
        pagination: Object.freeze({ page, limit, total, totalPages: Math.ceil(total / limit) }),
      });
    },

    async getById(id) {
      const product = await products.findById(id);
      if (product === undefined) {
        throw productNotFound();
      }
      return product;
    },

    async create(input) {
      return readBack(await products.create(input));
    },

    async update(id, patch) {
      if (!(await products.update(id, patch))) {
        throw productNotFound();
      }
      return readBack(id);
    },

    async archive(id) {
      if (!(await products.archive(id))) {
        throw productNotFound();
      }
      return readBack(id);
    },
  };

  return Object.freeze(service);
}
