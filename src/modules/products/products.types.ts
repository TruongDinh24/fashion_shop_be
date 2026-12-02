import type { ProductGender, ProductSort } from '../../constants/catalog.constants.js';

/** Optional list filters. Every field is optional and independent. */
export interface ProductFilters {
  /** Category slug; also matches products of its direct sub-categories. */
  readonly category?: string | undefined;
  readonly brand?: string | undefined;
  readonly sport?: string | undefined;
  readonly gender?: ProductGender | undefined;
  /** Variant size, case-insensitive. */
  readonly size?: string | undefined;
  /** Variant color: its code (`black`) or its label, case/accent-insensitive. */
  readonly color?: string | undefined;
  /** Inclusive bounds on the effective (variant override or base) price in VND. */
  readonly minPrice?: number | undefined;
  readonly maxPrice?: number | undefined;
  /** Accent-insensitive full-text query over name and description. */
  readonly search?: string | undefined;
}

/** Validated GET /products query: filters plus paging and ordering. */
export interface ListProductsQuery extends ProductFilters {
  readonly page: number;
  readonly limit: number;
  readonly sort: ProductSort;
}

/** What the repository needs to fetch one page. */
export interface ProductListParams extends ProductFilters {
  readonly sort: ProductSort;
  readonly limit: number;
  readonly offset: number;
}

export interface NamedRef {
  readonly name: string;
  readonly slug: string;
}

export interface ProductListItem {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly gender: ProductGender;
  readonly currency: string;
  readonly brand: NamedRef;
  readonly category: NamedRef;
  /** Primary image, or `null` when the product has no images. */
  readonly thumbnailUrl: string | null;
  /** Lowest/highest effective price across variants (base price when there are none). */
  readonly priceMin: number;
  readonly priceMax: number;
}

export interface ProductVariantView {
  readonly id: string;
  readonly sku: string;
  readonly size: string;
  /** Display label of the color. */
  readonly color: string;
  /** Stable language-neutral color code, e.g. `black`. */
  readonly colorCode: string;
  readonly colorHex: string | null;
  /** Effective price in VND (variant override, else the product's base price). */
  readonly price: number;
  readonly stockQuantity: number;
  readonly inStock: boolean;
}

export interface ProductImageView {
  readonly id: string;
  readonly url: string;
  /** Stored alt text, or the product name when none is stored. */
  readonly alt: string;
  readonly position: number;
  readonly variantId: string | null;
}

export interface ProductDetail extends ProductListItem {
  readonly description: string;
  readonly basePrice: number;
  readonly createdAt: Date;
  readonly variants: readonly ProductVariantView[];
  readonly images: readonly ProductImageView[];
  readonly sports: readonly NamedRef[];
}

export interface ProductPage {
  readonly items: readonly ProductListItem[];
  readonly total: number;
}

export interface Pagination {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly totalPages: number;
}

export interface ProductListResult {
  readonly items: readonly ProductListItem[];
  readonly pagination: Pagination;
}

export interface ProductsRepository {
  /** Active products matching the filters, one page plus the total match count. */
  list(params: ProductListParams): Promise<ProductPage>;
  /** An active product by slug, or `undefined` (unknown slug, draft or archived). */
  findBySlug(slug: string): Promise<ProductDetail | undefined>;
}
