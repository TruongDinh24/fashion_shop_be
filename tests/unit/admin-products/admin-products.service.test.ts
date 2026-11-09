import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGINATION } from '../../../src/constants/catalog.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { NotFoundError } from '../../../src/lib/errors/http-errors.js';
import {
  createAdminProductsService,
  type AdminProductsService,
} from '../../../src/modules/admin-products/admin-products.service.js';
import type {
  AdminProductDetail,
  AdminProductListItem,
  AdminProductsRepository,
} from '../../../src/modules/admin-products/admin-products.types.js';
import type { CreateProductInput } from '../../../src/modules/admin-products/admin-products.schemas.js';

const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';
const TOTAL_MATCHES = 45;

const LIST_ITEM: AdminProductListItem = {
  id: PRODUCT_ID,
  status: 'draft',
  gender: 'men',
  name: 'Giày chạy bộ Aero 1',
  slug: 'giay-chay-bo-aero-1',
  brand: { name: 'Aeroflex', slug: 'aeroflex' },
  category: { name: 'Giày chạy bộ', slug: 'giay-chay-bo' },
  basePrice: 1_000_000,
  thumbnailUrl: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
};

const DETAIL: AdminProductDetail = {
  id: PRODUCT_ID,
  status: 'draft',
  gender: 'men',
  currency: 'VND',
  basePrice: 1_000_000,
  brand: { name: 'Aeroflex', slug: 'aeroflex' },
  category: { name: 'Giày chạy bộ', slug: 'giay-chay-bo' },
  translations: {
    vi: { name: 'Giày chạy bộ Aero 1', slug: 'giay-chay-bo-aero-1', description: '' },
    en: null,
  },
  sports: [],
  variants: [],
  images: [],
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
};

const CREATE_INPUT: CreateProductInput = {
  gender: 'men',
  status: 'draft',
  basePrice: 1_000_000,
  brand: 'aeroflex',
  category: 'giay-chay-bo',
  translations: { vi: { name: 'Giày chạy bộ Aero 1', description: '' } },
  sports: [],
  variants: [],
  images: [],
};

describe('admin products service', () => {
  let listMock: ReturnType<typeof vi.fn<AdminProductsRepository['list']>>;
  let findByIdMock: ReturnType<typeof vi.fn<AdminProductsRepository['findById']>>;
  let createMock: ReturnType<typeof vi.fn<AdminProductsRepository['create']>>;
  let updateMock: ReturnType<typeof vi.fn<AdminProductsRepository['update']>>;
  let archiveMock: ReturnType<typeof vi.fn<AdminProductsRepository['archive']>>;
  let service: AdminProductsService;

  beforeEach(() => {
    listMock = vi.fn<AdminProductsRepository['list']>(() =>
      Promise.resolve({ items: [LIST_ITEM], total: TOTAL_MATCHES }),
    );
    findByIdMock = vi.fn<AdminProductsRepository['findById']>(() => Promise.resolve(DETAIL));
    createMock = vi.fn<AdminProductsRepository['create']>(() => Promise.resolve(PRODUCT_ID));
    updateMock = vi.fn<AdminProductsRepository['update']>(() => Promise.resolve(true));
    archiveMock = vi.fn<AdminProductsRepository['archive']>(() => Promise.resolve(true));
    service = createAdminProductsService({
      products: {
        list: listMock,
        findById: findByIdMock,
        create: createMock,
        update: updateMock,
        archive: archiveMock,
      },
    });
  });

  describe('list', () => {
    it('turns page/limit into an offset and returns pagination', async () => {
      const result = await service.list({
        page: 3,
        limit: 10,
        sort: 'newest',
        locale: 'vi',
        status: 'draft',
      });

      expect(listMock).toHaveBeenCalledWith({
        limit: 10,
        offset: 2 * 10,
        sort: 'newest',
        locale: 'vi',
        status: 'draft',
      });
      expect(result.items).toEqual([LIST_ITEM]);
      expect(result.pagination).toEqual({
        page: 3,
        limit: 10,
        total: TOTAL_MATCHES,
        totalPages: Math.ceil(TOTAL_MATCHES / 10),
      });
    });

    it('starts at offset 0 on the first page', async () => {
      await service.list({
        page: PAGINATION.FIRST_PAGE,
        limit: PAGINATION.DEFAULT_LIMIT,
        sort: 'newest',
        locale: 'vi',
      });

      expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ offset: 0 }));
    });
  });

  describe('getById', () => {
    it('returns the product', async () => {
      await expect(service.getById(PRODUCT_ID)).resolves.toEqual(DETAIL);
    });

    it('throws 404 PRODUCT_NOT_FOUND for an unknown id', async () => {
      findByIdMock.mockResolvedValueOnce(undefined);

      const result = service.getById(PRODUCT_ID);

      await expect(result).rejects.toBeInstanceOf(NotFoundError);
      await expect(result).rejects.toMatchObject({
        statusCode: HTTP_STATUS.NOT_FOUND,
        code: ERROR_CODES.PRODUCT_NOT_FOUND,
      });
    });
  });

  describe('create', () => {
    it('creates, then returns the stored product', async () => {
      const result = await service.create(CREATE_INPUT);

      expect(createMock).toHaveBeenCalledWith(CREATE_INPUT);
      expect(findByIdMock).toHaveBeenCalledWith(PRODUCT_ID);
      expect(result).toEqual(DETAIL);
    });

    it('fails loudly if the created product cannot be read back', async () => {
      findByIdMock.mockResolvedValueOnce(undefined);

      await expect(service.create(CREATE_INPUT)).rejects.toMatchObject({
        statusCode: HTTP_STATUS.INTERNAL_SERVER_ERROR,
      });
    });
  });

  describe('update', () => {
    it('applies the patch and returns the stored product', async () => {
      const result = await service.update(PRODUCT_ID, { status: 'active' });

      expect(updateMock).toHaveBeenCalledWith(PRODUCT_ID, { status: 'active' });
      expect(result).toEqual(DETAIL);
    });

    it('throws 404 PRODUCT_NOT_FOUND when the repository finds no product', async () => {
      updateMock.mockResolvedValueOnce(false);

      await expect(service.update(PRODUCT_ID, { status: 'active' })).rejects.toMatchObject({
        statusCode: HTTP_STATUS.NOT_FOUND,
        code: ERROR_CODES.PRODUCT_NOT_FOUND,
      });
      expect(findByIdMock).not.toHaveBeenCalled();
    });
  });

  describe('archive', () => {
    it('archives and returns the product', async () => {
      const result = await service.archive(PRODUCT_ID);

      expect(archiveMock).toHaveBeenCalledWith(PRODUCT_ID);
      expect(result).toEqual(DETAIL);
    });

    it('throws 404 PRODUCT_NOT_FOUND for an unknown id', async () => {
      archiveMock.mockResolvedValueOnce(false);

      await expect(service.archive(PRODUCT_ID)).rejects.toMatchObject({
        code: ERROR_CODES.PRODUCT_NOT_FOUND,
      });
    });
  });
});
