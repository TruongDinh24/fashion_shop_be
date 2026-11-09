import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { InternalError, NotFoundError } from '../../../src/lib/errors/http-errors.js';
import type { AdminBrandView } from '../../../src/modules/admin-catalog/admin-brands.types.js';
import {
  createAdminBrandsService,
  createAdminColorsService,
} from '../../../src/modules/admin-catalog/admin-catalog.entity-services.js';
import type { CatalogRepository } from '../../../src/modules/admin-catalog/admin-catalog.service.js';
import type { UpdateBrandInput } from '../../../src/modules/admin-catalog/admin-brands.schemas.js';
import type { CreateBrandInput } from '../../../src/modules/admin-catalog/admin-brands.schemas.js';
import type { UpdateColorInput } from '../../../src/modules/admin-catalog/admin-colors.schemas.js';
import type { CreateColorInput } from '../../../src/modules/admin-catalog/admin-colors.schemas.js';
import type { AdminColorView } from '../../../src/modules/admin-catalog/admin-colors.types.js';

const BRAND_ID = '11111111-1111-4111-8111-111111111111';

const BRAND: AdminBrandView = {
  id: BRAND_ID,
  name: 'Aeroflex',
  slug: 'aeroflex',
  productCount: 4,
  createdAt: new Date('2026-01-01T00:00:00Z'),
};

const COLOR: AdminColorView = {
  code: 'black',
  hex: '#111111',
  labels: { vi: 'Đen', en: 'Black' },
  variantCount: 3,
  createdAt: new Date('2026-01-01T00:00:00Z'),
};

type BrandRepository = CatalogRepository<AdminBrandView, CreateBrandInput, UpdateBrandInput>;
type ColorRepository = CatalogRepository<AdminColorView, CreateColorInput, UpdateColorInput>;

function brandRepository(overrides: Partial<BrandRepository> = {}): BrandRepository {
  return {
    list: vi.fn<BrandRepository['list']>().mockResolvedValue([BRAND]),
    findByKey: vi.fn<BrandRepository['findByKey']>().mockResolvedValue(BRAND),
    create: vi.fn<BrandRepository['create']>().mockResolvedValue(BRAND_ID),
    update: vi.fn<BrandRepository['update']>().mockResolvedValue(true),
    remove: vi.fn<BrandRepository['remove']>().mockResolvedValue(true),
    ...overrides,
  };
}

function colorRepository(overrides: Partial<ColorRepository> = {}): ColorRepository {
  return {
    list: vi.fn<ColorRepository['list']>().mockResolvedValue([COLOR]),
    findByKey: vi.fn<ColorRepository['findByKey']>().mockResolvedValue(COLOR),
    create: vi.fn<ColorRepository['create']>().mockResolvedValue(COLOR.code),
    update: vi.fn<ColorRepository['update']>().mockResolvedValue(true),
    remove: vi.fn<ColorRepository['remove']>().mockResolvedValue(true),
    ...overrides,
  };
}

async function rejection<TValue>(promise: Promise<TValue>): Promise<Error | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error : undefined;
  }
  return undefined;
}

describe('generic catalog CRUD service (brands)', () => {
  it('lists what the repository returns', async () => {
    const service = createAdminBrandsService({ brands: brandRepository() });

    expect(await service.list()).toEqual([BRAND]);
  });

  it('gets one entity, or answers 404 BRAND_NOT_FOUND', async () => {
    const found = createAdminBrandsService({ brands: brandRepository() });
    const missing = createAdminBrandsService({
      brands: brandRepository({ findByKey: vi.fn().mockResolvedValue(undefined) }),
    });

    expect(await found.get(BRAND_ID)).toEqual(BRAND);
    const error = await rejection(missing.get(BRAND_ID));
    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as NotFoundError).statusCode).toBe(HTTP_STATUS.NOT_FOUND);
    expect((error as NotFoundError).code).toBe(ERROR_CODES.BRAND_NOT_FOUND);
  });

  it('creates and reads the new row back', async () => {
    const create = vi.fn<BrandRepository['create']>().mockResolvedValue(BRAND_ID);
    const findByKey = vi.fn<BrandRepository['findByKey']>().mockResolvedValue(BRAND);
    const service = createAdminBrandsService({ brands: brandRepository({ create, findByKey }) });

    const created = await service.create({ name: 'Aeroflex' });

    expect(create).toHaveBeenCalledWith({ name: 'Aeroflex' });
    expect(findByKey).toHaveBeenCalledWith(BRAND_ID);
    expect(created).toEqual(BRAND);
  });

  it('treats a vanished row after a successful write as an internal error', async () => {
    const service = createAdminBrandsService({
      brands: brandRepository({ findByKey: vi.fn().mockResolvedValue(undefined) }),
    });

    expect(await rejection(service.create({ name: 'Aeroflex' }))).toBeInstanceOf(InternalError);
  });

  it('updates and reads back, or answers 404 when the row does not exist', async () => {
    const ok = createAdminBrandsService({ brands: brandRepository() });
    const findByKey = vi.fn<BrandRepository['findByKey']>().mockResolvedValue(BRAND);
    const missing = createAdminBrandsService({
      brands: brandRepository({ update: vi.fn().mockResolvedValue(false), findByKey }),
    });

    expect(await ok.update(BRAND_ID, { name: 'Aeroflex 2' })).toEqual(BRAND);
    const error = await rejection(missing.update(BRAND_ID, { name: 'x' }));
    expect(error).toBeInstanceOf(NotFoundError);
    expect(findByKey).not.toHaveBeenCalled();
  });

  it('removes, or answers 404 when the row does not exist', async () => {
    const ok = createAdminBrandsService({ brands: brandRepository() });
    const missing = createAdminBrandsService({
      brands: brandRepository({ remove: vi.fn().mockResolvedValue(false) }),
    });

    await expect(ok.remove(BRAND_ID)).resolves.toBeUndefined();
    expect(await rejection(missing.remove(BRAND_ID))).toBeInstanceOf(NotFoundError);
  });
});

describe('color service', () => {
  it('refuses to change a color code with 422 COLOR_CODE_IMMUTABLE', async () => {
    const update = vi.fn<ColorRepository['update']>().mockResolvedValue(true);
    const service = createAdminColorsService({ colors: colorRepository({ update }) });

    const error = await rejection(service.update('black', { code: 'jet-black' }));

    expect(error).toMatchObject({
      statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
      code: ERROR_CODES.COLOR_CODE_IMMUTABLE,
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('accepts a body that repeats the current code', async () => {
    const update = vi.fn<ColorRepository['update']>().mockResolvedValue(true);
    const service = createAdminColorsService({ colors: colorRepository({ update }) });

    const updated = await service.update('black', { code: 'black', hex: '#000000' });

    expect(update).toHaveBeenCalledWith('black', { code: 'black', hex: '#000000' });
    expect(updated).toEqual(COLOR);
  });

  it('answers 404 COLOR_NOT_FOUND for an unknown code', async () => {
    const service = createAdminColorsService({
      colors: colorRepository({ findByKey: vi.fn().mockResolvedValue(undefined) }),
    });

    const error = await rejection(service.get('ghost'));

    expect(error).toMatchObject({ code: ERROR_CODES.COLOR_NOT_FOUND });
  });
});
