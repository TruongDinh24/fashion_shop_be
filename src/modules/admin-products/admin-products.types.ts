import type { ProductGender, ProductStatus } from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import type {
  CreateProductInput,
  ListAdminProductsQuery,
  UpdateProductInput,
} from './admin-products.schemas.js';

export interface NamedRef {
  readonly name: string;
  readonly slug: string;
}

/** What the repository needs to fetch one page of the admin list. */
export type AdminProductListParams = Omit<ListAdminProductsQuery, 'page'> & {
  readonly offset: number;
};

export interface AdminProductListItem {
  readonly id: string;
  readonly status: ProductStatus;
  readonly gender: ProductGender;
  /** Name and slug in the requested language (default language when not translated). */
  readonly name: string;
  readonly slug: string;
  readonly brand: NamedRef;
  readonly category: NamedRef;
  readonly basePrice: number;
  readonly thumbnailUrl: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AdminProductPage {
  readonly items: readonly AdminProductListItem[];
  readonly total: number;
}

export interface AdminProductTranslation {
  readonly name: string;
  readonly slug: string;
  readonly description: string;
}

export interface AdminVariantView {
  readonly id: string;
  readonly sku: string;
  readonly size: string;
  readonly colorCode: string;
  /** The stored override, `null` when the variant uses the product's base price. */
  readonly price: number | null;
  readonly effectivePrice: number;
  readonly stockQuantity: number;
}

export interface AdminImageView {
  readonly id: string;
  readonly url: string;
  /** Stored alt text, `''` when none (no fallback here: this is the raw editing view). */
  readonly alt: string;
  readonly position: number;
  readonly variantId: string | null;
  readonly variantSku: string | null;
}

/** Raw editing view of a product: every translation, every variant, whatever the status. */
export interface AdminProductDetail {
  readonly id: string;
  readonly status: ProductStatus;
  readonly gender: ProductGender;
  readonly currency: string;
  readonly basePrice: number;
  readonly brand: NamedRef;
  /** Category name and slug in the default language. */
  readonly category: NamedRef;
  readonly translations: {
    readonly vi: AdminProductTranslation;
    readonly en: AdminProductTranslation | null;
  };
  /** Sports with their default-language names and slugs. */
  readonly sports: readonly NamedRef[];
  readonly variants: readonly AdminVariantView[];
  readonly images: readonly AdminImageView[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface Pagination {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly totalPages: number;
}

export interface AdminProductListResult {
  readonly items: readonly AdminProductListItem[];
  readonly pagination: Pagination;
}

export interface AdminProductsRepository {
  list(params: AdminProductListParams): Promise<AdminProductPage>;
  findById(id: string): Promise<AdminProductDetail | undefined>;
  /**
   * Insert the product with its translations, sports, variants and images in one transaction.
   * @returns the new product id
   * @throws UnprocessableEntityError for unknown brand/category/sport/color/variant references
   * @throws ConflictError for a taken slug or sku
   */
  create(input: CreateProductInput): Promise<string>;
  /** Apply the patch in one transaction. `false` when the product does not exist. */
  update(id: string, patch: UpdateProductInput): Promise<boolean>;
  /** Soft delete: status becomes `archived`. `false` when the product does not exist. */
  archive(id: string): Promise<boolean>;
}

/** The query-builder surface shared by `Database` and a transaction handle. */
export type Queryable = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;
