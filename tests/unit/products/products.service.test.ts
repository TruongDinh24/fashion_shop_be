import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALES, PAGINATION } from '../../../src/constants/catalog.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { NotFoundError } from '../../../src/lib/errors/http-errors.js';
import {
  createProductsService,
  type ProductsService,
} from '../../../src/modules/products/products.service.js';
import type {
  ProductDetail,
  ProductListItem,
  ProductsRepository,
} from '../../../src/modules/products/products.types.js';

const LIST_ITEM: ProductListItem = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'giay-chay-bo-aero-1',
  name: 'Giày chạy bộ Aero 1',
  gender: 'men',
  currency: 'VND',
  brand: { name: 'Aeroflex', slug: 'aeroflex' },
  category: { name: 'Giày chạy bộ', slug: 'giay-chay-bo' },
  thumbnailUrl: null,
  priceMin: 1_000_000,
  priceMax: 1_200_000,
};

const DETAIL: ProductDetail = {
  ...LIST_ITEM,
  description: 'Giày nhẹ, êm.',
  basePrice: 1_000_000,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  variants: [],
  images: [],
  sports: [],
};

const TOTAL_MATCHES = 45;

describe('products service', () => {
  let listMock: ReturnType<typeof vi.fn<ProductsRepository['list']>>;
  let findBySlugMock: ReturnType<typeof vi.fn<ProductsRepository['findBySlug']>>;
  let service: ProductsService;

  beforeEach(() => {
    listMock = vi.fn<ProductsRepository['list']>(() =>
      Promise.resolve({ items: [LIST_ITEM], total: TOTAL_MATCHES }),
    );
    findBySlugMock = vi.fn<ProductsRepository['findBySlug']>(() => Promise.resolve(DETAIL));
    service = createProductsService({ products: { list: listMock, findBySlug: findBySlugMock } });
  });

  describe('list', () => {
    it('converts page/limit into limit/offset for the repository', async () => {
      await service.list({ page: 3, limit: 10, sort: 'newest', locale: 'vi' });

      expect(listMock).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 10, offset: 20, sort: 'newest' }),
      );
    });

    it('starts at offset 0 on the first page', async () => {
      await service.list({ page: PAGINATION.FIRST_PAGE, limit: 20, sort: 'newest', locale: 'vi' });

      expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ offset: 0 }));
    });

    it('does not leak page into the repository parameters', async () => {
      await service.list({ page: 2, limit: 10, sort: 'newest', locale: 'vi' });

      expect(listMock.mock.calls[0]?.[0]).not.toHaveProperty('page');
    });

    it('maps the search term and filters through to the repository', async () => {
      await service.list({
        page: 1,
        limit: 20,
        sort: 'price_asc',
        locale: 'vi',
        search: 'giay',
        brand: 'aeroflex',
        minPrice: 100,
      });

      expect(listMock).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'giay',
          brand: 'aeroflex',
          minPrice: 100,
          sort: 'price_asc',
        }),
      );
    });

    it.each(LOCALES)('passes the %s locale to the repository', async (locale) => {
      await service.list({ page: 1, limit: 20, sort: 'newest', locale });

      expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ locale }));
    });

    it('returns items with pagination metadata', async () => {
      const result = await service.list({ page: 2, limit: 20, sort: 'newest', locale: 'vi' });

      expect(result.items).toEqual([LIST_ITEM]);
      expect(result.pagination).toEqual({
        page: 2,
        limit: 20,
        total: TOTAL_MATCHES,
        totalPages: 3,
      });
    });

    it('reports zero pages when nothing matches', async () => {
      listMock.mockResolvedValueOnce({ items: [], total: 0 });

      const result = await service.list({ page: 1, limit: 20, sort: 'newest', locale: 'vi' });

      expect(result.pagination).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
    });
  });

  describe('getBySlug', () => {
    it('returns the product detail', async () => {
      await expect(service.getBySlug(DETAIL.slug, 'vi')).resolves.toEqual(DETAIL);
      expect(findBySlugMock).toHaveBeenCalledWith(DETAIL.slug, 'vi');
    });

    it.each(LOCALES)('looks the slug up in the %s locale', async (locale) => {
      await service.getBySlug(DETAIL.slug, locale);

      expect(findBySlugMock).toHaveBeenCalledWith(DETAIL.slug, locale);
    });

    it('throws 404 PRODUCT_NOT_FOUND when the slug is unknown', async () => {
      findBySlugMock.mockResolvedValueOnce(undefined);

      const pending = service.getBySlug('missing', 'en');

      await expect(pending).rejects.toBeInstanceOf(NotFoundError);
      await expect(pending).rejects.toMatchObject({ code: ERROR_CODES.PRODUCT_NOT_FOUND });
    });
  });
});
