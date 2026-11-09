import { PRODUCT_GENDERS, PRODUCT_SORTS, type Locale } from '../../constants/catalog.constants.js';
import { sortSizes } from './catalog-sizes.js';
import type {
  CatalogFilters,
  CatalogFiltersRepository,
  CategoryFilterOption,
  CategoryRow,
  FilterOption,
} from './catalog.types.js';

export interface CatalogService {
  getFilters(locale: Locale): Promise<CatalogFilters>;
}

export interface CatalogServiceDependencies {
  readonly filters: CatalogFiltersRepository;
}

function toOption(row: CategoryRow): FilterOption {
  return Object.freeze({ name: row.name, slug: row.slug });
}

/**
 * Nests sub-categories under their parent. Top-level order and children order follow `rows`.
 * A row whose parent is not in `rows` is listed at the top level so it stays reachable.
 * The tree is two levels deep; anything deeper is not represented.
 */
export function buildCategoryTree(rows: readonly CategoryRow[]): readonly CategoryFilterOption[] {
  const ids = new Set(rows.map((row) => row.id));
  const isNested = (row: CategoryRow): boolean => row.parentId !== null && ids.has(row.parentId);

  const childrenByParent = new Map<string, readonly FilterOption[]>();
  for (const row of rows) {
    if (row.parentId !== null && isNested(row)) {
      childrenByParent.set(row.parentId, [
        ...(childrenByParent.get(row.parentId) ?? []),
        toOption(row),
      ]);
    }
  }

  return rows
    .filter((row) => !isNested(row))
    .map((row) =>
      Object.freeze({
        ...toOption(row),
        children: Object.freeze(childrenByParent.get(row.id) ?? []),
      }),
    );
}

export function createCatalogService(deps: CatalogServiceDependencies): CatalogService {
  const { filters } = deps;

  const service: CatalogService = {
    async getFilters(locale) {
      const [categories, brands, sports, colors, sizes, price] = await Promise.all([
        filters.listCategories(locale),
        filters.listBrands(),
        filters.listSports(locale),
        filters.listColors(locale),
        filters.listSizes(),
        filters.getPriceRange(),
      ]);

      return Object.freeze({
        categories: buildCategoryTree(categories),
        brands,
        sports,
        colors,
        sizes: sortSizes(sizes),
        genders: PRODUCT_GENDERS,
        sorts: PRODUCT_SORTS,
        price,
      });
    },
  };

  return Object.freeze(service);
}
