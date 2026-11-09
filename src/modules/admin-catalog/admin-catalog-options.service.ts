import {
  ADMIN_PRODUCT_SORTS,
  type AdminProductSort,
} from '../../constants/admin-products.constants.js';
import {
  PRODUCT_GENDERS,
  PRODUCT_STATUSES,
  type ProductGender,
  type ProductStatus,
} from '../../constants/catalog.constants.js';
import { sortSizes } from '../catalog/catalog-sizes.js';
import type { AdminCategoryView } from './admin-categories.types.js';
import type {
  AdminBrandsRepository,
  AdminCategoriesRepository,
  AdminColorsRepository,
  AdminSportsRepository,
} from './admin-catalog.entity-services.js';
import type { NameSlugTranslations } from './admin-catalog.types.js';
import type { ColorLabels } from './admin-colors.types.js';

export interface BrandOption {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface CategoryOptionChild {
  readonly id: string;
  readonly translations: NameSlugTranslations;
}

export interface CategoryOption extends CategoryOptionChild {
  /** Direct sub-categories (the tree is two levels deep). */
  readonly children: readonly CategoryOptionChild[];
}

export interface SportOption {
  readonly id: string;
  readonly translations: NameSlugTranslations;
}

export interface ColorOption {
  readonly code: string;
  readonly hex: string | null;
  readonly labels: ColorLabels;
}

/** Everything the admin product form offers in its drop-downs, whatever the product status. */
export interface AdminCatalogOptions {
  readonly brands: readonly BrandOption[];
  readonly categories: readonly CategoryOption[];
  readonly sports: readonly SportOption[];
  readonly colors: readonly ColorOption[];
  /** Sizes already used by some variant (size is free text, not an entity). */
  readonly sizes: readonly string[];
  readonly genders: readonly ProductGender[];
  readonly statuses: readonly ProductStatus[];
  /** Orderings of the admin product list. */
  readonly sorts: readonly AdminProductSort[];
}

export interface SizesRepository {
  /** Distinct variant sizes over every product, in no particular order. */
  listSizes(): Promise<readonly string[]>;
}

export interface AdminCatalogOptionsService {
  getOptions(): Promise<AdminCatalogOptions>;
}

export interface AdminCatalogOptionsDependencies {
  readonly brands: Pick<AdminBrandsRepository, 'list'>;
  readonly categories: Pick<AdminCategoriesRepository, 'list'>;
  readonly sports: Pick<AdminSportsRepository, 'list'>;
  readonly colors: Pick<AdminColorsRepository, 'list'>;
  readonly sizes: SizesRepository;
}

function toChild(view: AdminCategoryView): CategoryOptionChild {
  return Object.freeze({ id: view.id, translations: view.translations });
}

/**
 * Nests sub-categories under their parent. Top-level order and children order follow `views`.
 * A category whose parent is not in `views` is listed at the top level so it stays reachable.
 */
export function buildCategoryOptionTree(
  views: readonly AdminCategoryView[],
): readonly CategoryOption[] {
  const ids = new Set(views.map((view) => view.id));
  const isNested = (view: AdminCategoryView): boolean =>
    view.parentId !== null && ids.has(view.parentId);

  const childrenByParent = new Map<string, readonly CategoryOptionChild[]>();
  for (const view of views) {
    if (view.parentId !== null && isNested(view)) {
      childrenByParent.set(view.parentId, [
        ...(childrenByParent.get(view.parentId) ?? []),
        toChild(view),
      ]);
    }
  }

  return views
    .filter((view) => !isNested(view))
    .map((view) =>
      Object.freeze({
        ...toChild(view),
        children: Object.freeze(childrenByParent.get(view.id) ?? []),
      }),
    );
}

export function createAdminCatalogOptionsService(
  deps: AdminCatalogOptionsDependencies,
): AdminCatalogOptionsService {
  const service: AdminCatalogOptionsService = {
    async getOptions() {
      const [brands, categories, sports, colors, sizes] = await Promise.all([
        deps.brands.list(),
        deps.categories.list(),
        deps.sports.list(),
        deps.colors.list(),
        deps.sizes.listSizes(),
      ]);

      return Object.freeze({
        brands: brands.map((brand) =>
          Object.freeze({ id: brand.id, name: brand.name, slug: brand.slug }),
        ),
        categories: buildCategoryOptionTree(categories),
        sports: sports.map((sport) =>
          Object.freeze({ id: sport.id, translations: sport.translations }),
        ),
        colors: colors.map((color) =>
          Object.freeze({ code: color.code, hex: color.hex, labels: color.labels }),
        ),
        sizes: sortSizes(sizes),
        genders: PRODUCT_GENDERS,
        statuses: PRODUCT_STATUSES,
        sorts: ADMIN_PRODUCT_SORTS,
      });
    },
  };

  return Object.freeze(service);
}
