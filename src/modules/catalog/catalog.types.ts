import type { Locale, ProductGender, ProductSort } from '../../constants/catalog.constants.js';

/** A filter choice shown in a menu: its text and the slug the products endpoint accepts. */
export interface FilterOption {
  readonly name: string;
  readonly slug: string;
}

export interface CategoryFilterOption extends FilterOption {
  /** Direct sub-categories in use (the tree is two levels deep). */
  readonly children: readonly FilterOption[];
}

export interface ColorFilterOption {
  /** Stable code accepted by `?color=`. */
  readonly code: string;
  /** Display label in the requested language (default language when untranslated). */
  readonly label: string;
  readonly hex: string | null;
}

/** Effective VND price bounds of the public products; both `null` when there are none. */
export interface PriceRange {
  readonly min: number | null;
  readonly max: number | null;
}

/** A category as stored: flat, with the link to its parent. */
export interface CategoryRow extends FilterOption {
  readonly id: string;
  readonly parentId: string | null;
}

/**
 * Everything here only covers what PUBLIC products use (active, with default-language text), so
 * no option leads to an empty product list. Text comes in the requested language and falls back to
 * the default language per row.
 */
export interface CatalogFiltersRepository {
  /** Used categories plus the parents of used sub-categories, ordered by `sort_order`. */
  listCategories(locale: Locale): Promise<readonly CategoryRow[]>;
  listBrands(): Promise<readonly FilterOption[]>;
  listSports(locale: Locale): Promise<readonly FilterOption[]>;
  listColors(locale: Locale): Promise<readonly ColorFilterOption[]>;
  /** Distinct variant sizes, in no particular order. */
  listSizes(): Promise<readonly string[]>;
  getPriceRange(): Promise<PriceRange>;
}

export interface CatalogFilters {
  readonly categories: readonly CategoryFilterOption[];
  readonly brands: readonly FilterOption[];
  readonly sports: readonly FilterOption[];
  readonly colors: readonly ColorFilterOption[];
  readonly sizes: readonly string[];
  readonly genders: readonly ProductGender[];
  readonly sorts: readonly ProductSort[];
  readonly price: PriceRange;
}
