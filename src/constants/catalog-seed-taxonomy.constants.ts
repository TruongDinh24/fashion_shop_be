/**
 * Sample sport-fashion taxonomy (brands, sports, categories, colors) used by
 * `npm run db:seed` (development/demo data only). Everything is fictional.
 * Every translated entity carries both Vietnamese (full diacritics) and English text.
 */
import type { Locale, ProductGender } from './catalog.constants.js';

/** One text per supported language. */
export type Localized = Readonly<Record<Locale, string>>;

export interface SeedBrand {
  readonly name: string;
  readonly slug: string;
}

/** A translated entity. `key` is a stable id used only to link seed rows together. */
export interface SeedTranslated {
  readonly key: string;
  readonly name: Localized;
  readonly slug: Localized;
}

export type SeedSport = SeedTranslated;

export interface SeedCategory extends SeedTranslated {
  /** `key` of the parent category; omitted for top-level categories. */
  readonly parent?: string;
  readonly sortOrder: number;
}

export interface SeedColor {
  /** Stable language-neutral code stored on variants, e.g. `black`. */
  readonly code: string;
  readonly hex: string;
  readonly label: Localized;
}

export interface SeedProduct {
  readonly name: Localized;
  /** The Vietnamese slug identifies the product when the seeder re-runs. */
  readonly slug: Localized;
  readonly description: Localized;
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
  BLACK: { code: 'black', hex: '#111111', label: { vi: 'Đen', en: 'Black' } },
  WHITE: { code: 'white', hex: '#FFFFFF', label: { vi: 'Trắng', en: 'White' } },
  BLUE: { code: 'blue', hex: '#1E40AF', label: { vi: 'Xanh dương', en: 'Blue' } },
  RED: { code: 'red', hex: '#DC2626', label: { vi: 'Đỏ', en: 'Red' } },
  GRAY: { code: 'gray', hex: '#6B7280', label: { vi: 'Xám', en: 'Gray' } },
  GREEN: { code: 'green', hex: '#16A34A', label: { vi: 'Xanh lá', en: 'Green' } },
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
    name: { vi: 'Chạy bộ', en: 'Running' },
    slug: { vi: 'chay-bo', en: 'running' },
  },
  {
    key: 'football',
    name: { vi: 'Bóng đá', en: 'Football' },
    slug: { vi: 'bong-da', en: 'football' },
  },
  { key: 'gym', name: { vi: 'Gym', en: 'Gym' }, slug: { vi: 'gym', en: 'gym' } },
  { key: 'yoga', name: { vi: 'Yoga', en: 'Yoga' }, slug: { vi: 'yoga', en: 'yoga' } },
  {
    key: 'swimming',
    name: { vi: 'Bơi lội', en: 'Swimming' },
    slug: { vi: 'boi-loi', en: 'swimming' },
  },
  {
    key: 'basketball',
    name: { vi: 'Bóng rổ', en: 'Basketball' },
    slug: { vi: 'bong-ro', en: 'basketball' },
  },
]);

/** Parents must be listed before their children. */
export const SEED_CATEGORIES: readonly SeedCategory[] = Object.freeze([
  {
    key: 'shoes',
    name: { vi: 'Giày', en: 'Shoes' },
    slug: { vi: 'giay', en: 'shoes' },
    sortOrder: 1,
  },
  {
    key: 'tops',
    name: { vi: 'Áo', en: 'Tops' },
    slug: { vi: 'ao', en: 'tops' },
    sortOrder: 2,
  },
  {
    key: 'bottoms',
    name: { vi: 'Quần', en: 'Bottoms' },
    slug: { vi: 'quan', en: 'bottoms' },
    sortOrder: 3,
  },
  {
    key: 'accessories',
    name: { vi: 'Phụ kiện', en: 'Accessories' },
    slug: { vi: 'phu-kien', en: 'accessories' },
    sortOrder: 4,
  },
  {
    key: 'running-shoes',
    name: { vi: 'Giày chạy bộ', en: 'Running shoes' },
    slug: { vi: 'giay-chay-bo', en: 'running-shoes' },
    parent: 'shoes',
    sortOrder: 1,
  },
  {
    key: 'football-boots',
    name: { vi: 'Giày bóng đá', en: 'Football boots' },
    slug: { vi: 'giay-bong-da', en: 'football-boots' },
    parent: 'shoes',
    sortOrder: 2,
  },
  {
    key: 'training-shoes',
    name: { vi: 'Giày tập gym', en: 'Training shoes' },
    slug: { vi: 'giay-tap-gym', en: 'training-shoes' },
    parent: 'shoes',
    sortOrder: 3,
  },
  {
    key: 'sports-t-shirts',
    name: { vi: 'Áo thun thể thao', en: 'Sports T-shirts' },
    slug: { vi: 'ao-thun-the-thao', en: 'sports-t-shirts' },
    parent: 'tops',
    sortOrder: 1,
  },
  {
    key: 'jackets',
    name: { vi: 'Áo khoác', en: 'Jackets' },
    slug: { vi: 'ao-khoac', en: 'jackets' },
    parent: 'tops',
    sortOrder: 2,
  },
  {
    key: 'shorts',
    name: { vi: 'Quần short', en: 'Shorts' },
    slug: { vi: 'quan-short', en: 'shorts' },
    parent: 'bottoms',
    sortOrder: 1,
  },
  {
    key: 'leggings',
    name: { vi: 'Quần legging', en: 'Leggings' },
    slug: { vi: 'quan-legging', en: 'leggings' },
    parent: 'bottoms',
    sortOrder: 2,
  },
  {
    key: 'socks',
    name: { vi: 'Tất', en: 'Socks' },
    slug: { vi: 'tat', en: 'socks' },
    parent: 'accessories',
    sortOrder: 1,
  },
  {
    key: 'bags',
    name: { vi: 'Balo & túi', en: 'Backpacks & bags' },
    slug: { vi: 'balo-tui', en: 'backpacks-bags' },
    parent: 'accessories',
    sortOrder: 2,
  },
]);
