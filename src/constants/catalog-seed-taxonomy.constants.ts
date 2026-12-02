/**
 * Sample sport-fashion taxonomy (brands, sports, categories, colors) used by
 * `npm run db:seed` (development/demo data only). Everything is fictional.
 * Text is Vietnamese (full diacritics).
 */
import type { ProductGender } from './catalog.constants.js';

export interface SeedBrand {
  readonly name: string;
  readonly slug: string;
}

/** An entity with a name and a slug. `key` is a stable id used only to link seed rows together. */
export interface SeedNamed {
  readonly key: string;
  readonly name: string;
  readonly slug: string;
}

export type SeedSport = SeedNamed;

export interface SeedCategory extends SeedNamed {
  /** `key` of the parent category; omitted for top-level categories. */
  readonly parent?: string;
  readonly sortOrder: number;
}

export interface SeedColor {
  /** Stable code stored on variants, e.g. `black`. */
  readonly code: string;
  readonly hex: string;
  readonly label: string;
}

export interface SeedProduct {
  readonly name: string;
  /** The slug identifies the product when the seeder re-runs. */
  readonly slug: string;
  readonly description: string;
  /** Brand slug. */
  readonly brand: string;
  /** Category `key`. */
  readonly category: string;
  readonly gender: ProductGender;
  /** Whole VND. */
  readonly basePrice: number;
  /** Sport `key`s. */
  readonly sports: readonly string[];
  readonly sizes: readonly string[];
  readonly colors: readonly SeedColor[];
  /** One color that costs more than the base price (exercises variant price overrides). */
  readonly premiumColor?: { readonly code: string; readonly price: number };
}

export const SEED_IMAGE_BASE_URL = 'https://images.example.com/products';
export const SEED_IMAGE_EXTENSION = '.jpg';
export const SEED_IMAGES_PER_PRODUCT = 2;
/** Stock is derived from the product/variant position so the data is stable between runs. */
export const SEED_STOCK = Object.freeze({
  PRODUCT_FACTOR: 7,
  VARIANT_FACTOR: 3,
  MODULUS: 25,
} as const);

export const SEED_COLOR_PALETTE = Object.freeze({
  BLACK: { code: 'black', hex: '#111111', label: 'Đen' },
  WHITE: { code: 'white', hex: '#FFFFFF', label: 'Trắng' },
  BLUE: { code: 'blue', hex: '#1E40AF', label: 'Xanh dương' },
  RED: { code: 'red', hex: '#DC2626', label: 'Đỏ' },
  GRAY: { code: 'gray', hex: '#6B7280', label: 'Xám' },
  GREEN: { code: 'green', hex: '#16A34A', label: 'Xanh lá' },
} as const satisfies Record<string, SeedColor>);

export const SEED_COLORS: readonly SeedColor[] = Object.freeze(Object.values(SEED_COLOR_PALETTE));

export const SEED_SHOE_SIZES = Object.freeze(['39', '40', '41', '42', '43'] as const);
export const SEED_APPAREL_SIZES = Object.freeze(['S', 'M', 'L', 'XL'] as const);
export const SEED_ONE_SIZE = Object.freeze(['Free'] as const);

export const SEED_BRANDS: readonly SeedBrand[] = Object.freeze([
  { name: 'Aeroflex', slug: 'aeroflex' },
  { name: 'Stridex', slug: 'stridex' },
  { name: 'Kinetix', slug: 'kinetix' },
  { name: 'Vietrun', slug: 'vietrun' },
]);

export const SEED_SPORTS: readonly SeedSport[] = Object.freeze([
  {
    key: 'running',
    name: 'Chạy bộ',
    slug: 'chay-bo',
  },
  {
    key: 'football',
    name: 'Bóng đá',
    slug: 'bong-da',
  },
  { key: 'gym', name: 'Gym', slug: 'gym' },
  { key: 'yoga', name: 'Yoga', slug: 'yoga' },
  {
    key: 'swimming',
    name: 'Bơi lội',
    slug: 'boi-loi',
  },
  {
    key: 'basketball',
    name: 'Bóng rổ',
    slug: 'bong-ro',
  },
]);

/** Parents must be listed before their children. */
export const SEED_CATEGORIES: readonly SeedCategory[] = Object.freeze([
  {
    key: 'shoes',
    name: 'Giày',
    slug: 'giay',
    sortOrder: 1,
  },
  {
    key: 'tops',
    name: 'Áo',
    slug: 'ao',
    sortOrder: 2,
  },
  {
    key: 'bottoms',
    name: 'Quần',
    slug: 'quan',
    sortOrder: 3,
  },
  {
    key: 'accessories',
    name: 'Phụ kiện',
    slug: 'phu-kien',
    sortOrder: 4,
  },
  {
    key: 'running-shoes',
    name: 'Giày chạy bộ',
    slug: 'giay-chay-bo',
    parent: 'shoes',
    sortOrder: 1,
  },
  {
    key: 'football-boots',
    name: 'Giày bóng đá',
    slug: 'giay-bong-da',
    parent: 'shoes',
    sortOrder: 2,
  },
  {
    key: 'training-shoes',
    name: 'Giày tập gym',
    slug: 'giay-tap-gym',
    parent: 'shoes',
    sortOrder: 3,
  },
  {
    key: 'sports-t-shirts',
    name: 'Áo thun thể thao',
    slug: 'ao-thun-the-thao',
    parent: 'tops',
    sortOrder: 1,
  },
  {
    key: 'jackets',
    name: 'Áo khoác',
    slug: 'ao-khoac',
    parent: 'tops',
    sortOrder: 2,
  },
  {
    key: 'shorts',
    name: 'Quần short',
    slug: 'quan-short',
    parent: 'bottoms',
    sortOrder: 1,
  },
  {
    key: 'leggings',
    name: 'Quần legging',
    slug: 'quan-legging',
    parent: 'bottoms',
    sortOrder: 2,
  },
  {
    key: 'socks',
    name: 'Tất',
    slug: 'tat',
    parent: 'accessories',
    sortOrder: 1,
  },
  {
    key: 'bags',
    name: 'Balo & túi',
    slug: 'balo-tui',
    parent: 'accessories',
    sortOrder: 2,
  },
]);
