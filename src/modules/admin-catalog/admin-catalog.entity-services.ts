import {
  ADMIN_CATALOG_FIELDS,
  ADMIN_CATALOG_MESSAGES,
  CODE_IMMUTABLE_DETAIL_CODE,
} from '../../constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { NotFoundError, UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import { referenceDetail } from '../admin-products/admin-products.references.js';
import type { CreateBrandInput, UpdateBrandInput } from './admin-brands.schemas.js';
import type { AdminBrandView } from './admin-brands.types.js';
import type { CreateCategoryInput, UpdateCategoryInput } from './admin-categories.schemas.js';
import type { AdminCategoryView } from './admin-categories.types.js';
import {
  createCatalogCrudService,
  type CatalogCrudService,
  type CatalogRepository,
} from './admin-catalog.service.js';
import type { CreateColorInput, UpdateColorInput } from './admin-colors.schemas.js';
import type { AdminColorView } from './admin-colors.types.js';
import type { CreateSportInput, UpdateSportInput } from './admin-sports.schemas.js';
import type { AdminSportView } from './admin-sports.types.js';

export type AdminBrandsRepository = CatalogRepository<
  AdminBrandView,
  CreateBrandInput,
  UpdateBrandInput
>;
export type AdminCategoriesRepository = CatalogRepository<
  AdminCategoryView,
  CreateCategoryInput,
  UpdateCategoryInput
>;
export type AdminSportsRepository = CatalogRepository<
  AdminSportView,
  CreateSportInput,
  UpdateSportInput
>;
export type AdminColorsRepository = CatalogRepository<
  AdminColorView,
  CreateColorInput,
  UpdateColorInput
>;

export type AdminBrandsService = CatalogCrudService<
  AdminBrandView,
  CreateBrandInput,
  UpdateBrandInput
>;
export type AdminCategoriesService = CatalogCrudService<
  AdminCategoryView,
  CreateCategoryInput,
  UpdateCategoryInput
>;
export type AdminSportsService = CatalogCrudService<
  AdminSportView,
  CreateSportInput,
  UpdateSportInput
>;
export type AdminColorsService = CatalogCrudService<
  AdminColorView,
  CreateColorInput,
  UpdateColorInput
>;

export function createAdminBrandsService(deps: {
  readonly brands: AdminBrandsRepository;
}): AdminBrandsService {
  return createCatalogCrudService(
    deps.brands,
    () =>
      new NotFoundError({
        code: ERROR_CODES.BRAND_NOT_FOUND,
        message: ERROR_MESSAGES.BRAND_NOT_FOUND,
      }),
  );
}

export function createAdminCategoriesService(deps: {
  readonly categories: AdminCategoriesRepository;
}): AdminCategoriesService {
  return createCatalogCrudService(
    deps.categories,
    () =>
      new NotFoundError({
        code: ERROR_CODES.CATEGORY_NOT_FOUND,
        message: ERROR_MESSAGES.CATEGORY_NOT_FOUND,
      }),
  );
}

export function createAdminSportsService(deps: {
  readonly sports: AdminSportsRepository;
}): AdminSportsService {
  return createCatalogCrudService(
    deps.sports,
    () =>
      new NotFoundError({
        code: ERROR_CODES.SPORT_NOT_FOUND,
        message: ERROR_MESSAGES.SPORT_NOT_FOUND,
      }),
  );
}

/**
 * Colors are keyed by `code`, which variants refer to, so it can never change: a body that names
 * a different code is refused with 422 before anything is written.
 */
export function createAdminColorsService(deps: {
  readonly colors: AdminColorsRepository;
}): AdminColorsService {
  const crud = createCatalogCrudService(
    deps.colors,
    () =>
      new NotFoundError({
        code: ERROR_CODES.COLOR_NOT_FOUND,
        message: ERROR_MESSAGES.COLOR_NOT_FOUND,
      }),
  );

  const service: AdminColorsService = {
    ...crud,
    async update(key, patch) {
      if (patch.code !== undefined && patch.code !== key) {
        throw new UnprocessableEntityError({
          code: ERROR_CODES.COLOR_CODE_IMMUTABLE,
          message: ADMIN_CATALOG_MESSAGES.COLOR_CODE_IMMUTABLE,
          details: [
            referenceDetail(
              [ADMIN_CATALOG_FIELDS.CODE],
              ADMIN_CATALOG_MESSAGES.COLOR_CODE_IMMUTABLE,
              CODE_IMMUTABLE_DETAIL_CODE,
            ),
          ],
        });
      }
      return crud.update(key, patch);
    },
  };
  return Object.freeze(service);
}
