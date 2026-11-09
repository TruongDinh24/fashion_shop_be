/**
 * Static data behind the catalog integration fixtures (see `catalog-fixtures.ts` for how it is
 * inserted). Vietnamese is the default language; the English translation is optional on purpose.
 */
import type { ProductGender, ProductStatus } from '../../src/constants/catalog.constants.js';

export interface VariantFixture {
  readonly size: string;
  readonly colorCode: string;
  readonly price?: number;
  readonly stockQuantity?: number;
}

export interface ImageFixture {
  readonly url: string;
  readonly position: number;
  readonly alt?: string;
}

export interface NameSlug {
  readonly name: string;
  readonly slug: string;
}

export interface ProductText extends NameSlug {
  readonly description?: string;
}

/** Vietnamese is the default language and always present; English is optional. */
export interface Translated<TText> {
  readonly vi: TText;
  readonly en?: TText;
}

export interface ProductFixture {
  readonly text: Translated<ProductText>;
  readonly gender: ProductGender;
  readonly status?: ProductStatus;
  readonly basePrice: number;
  readonly brand: string;
  /** Vietnamese slug of the category. */
  readonly category: string;
  /** Vietnamese slugs of the sports. */
  readonly sports?: readonly string[];
  readonly variants?: readonly VariantFixture[];
  readonly images?: readonly ImageFixture[];
  readonly createdAt: Date;
}

export interface TaxonomyFixture extends Translated<NameSlug> {
  /** Vietnamese slug of the parent, which must be listed earlier. */
  readonly parent?: string;
}

export interface ColorFixture {
  readonly code: string;
  readonly hex: string;
  readonly labels: Translated<string>;
}

export const BRAND_SLUGS = Object.freeze({ AEROFLEX: 'aeroflex', STRIDEX: 'stridex' } as const);

/** Vietnamese (default language) slugs. */
export const CATEGORY_SLUGS = Object.freeze({
  SHOES: 'giay',
  RUNNING_SHOES: 'giay-chay-bo',
  APPAREL: 'ao-quan',
} as const);
export const CATEGORY_SLUGS_EN = Object.freeze({
  SHOES: 'shoes',
  RUNNING_SHOES: 'running-shoes',
  APPAREL: 'apparel',
} as const);

/** BADMINTON exists in Vietnamese only, to exercise the fallback to the default language. */
export const SPORT_SLUGS = Object.freeze({
  RUNNING: 'chay-bo',
  FOOTBALL: 'bong-da',
  BADMINTON: 'cau-long',
} as const);
export const SPORT_SLUGS_EN = Object.freeze({ RUNNING: 'running', FOOTBALL: 'football' } as const);

/** The `blue` color has no English label, to exercise the fallback. */
export const COLOR_CODES = Object.freeze({ BLACK: 'black', WHITE: 'white', BLUE: 'blue' } as const);

/** Vietnamese slugs. */
export const PRODUCT_SLUGS = Object.freeze({
  RUNNING_SHOE: 'giay-chay-bo-aero-1',
  GYM_TEE: 'ao-thun-tap-gym',
  FOOTBALL_SHORTS: 'quan-short-bong-da',
  SOCKS: 'tat-the-thao',
  DRAFT: 'giay-chay-bo-ban-nhap',
  ARCHIVED: 'giay-chay-bo-ngung-ban',
} as const);

/** English slugs. SOCKS has no English translation on purpose (fallback to Vietnamese). */
export const PRODUCT_SLUGS_EN = Object.freeze({
  RUNNING_SHOE: 'aero-1-running-shoes',
  GYM_TEE: 'gym-t-shirt',
  FOOTBALL_SHORTS: 'football-shorts',
  DRAFT: 'draft-running-shoes',
  ARCHIVED: 'discontinued-running-shoes',
} as const);

export const CATEGORY_FIXTURES: readonly TaxonomyFixture[] = Object.freeze([
  {
    vi: { name: 'Giày', slug: CATEGORY_SLUGS.SHOES },
    en: { name: 'Shoes', slug: CATEGORY_SLUGS_EN.SHOES },
  },
  {
    vi: { name: 'Giày chạy bộ', slug: CATEGORY_SLUGS.RUNNING_SHOES },
    en: { name: 'Running shoes', slug: CATEGORY_SLUGS_EN.RUNNING_SHOES },
    parent: CATEGORY_SLUGS.SHOES,
  },
  {
    vi: { name: 'Áo quần', slug: CATEGORY_SLUGS.APPAREL },
    en: { name: 'Apparel', slug: CATEGORY_SLUGS_EN.APPAREL },
  },
]);

export const SPORT_FIXTURES: readonly Translated<NameSlug>[] = Object.freeze([
  {
    vi: { name: 'Chạy bộ', slug: SPORT_SLUGS.RUNNING },
    en: { name: 'Running', slug: SPORT_SLUGS_EN.RUNNING },
  },
  {
    vi: { name: 'Bóng đá', slug: SPORT_SLUGS.FOOTBALL },
    en: { name: 'Football', slug: SPORT_SLUGS_EN.FOOTBALL },
  },
  { vi: { name: 'Cầu lông', slug: SPORT_SLUGS.BADMINTON } },
]);

export const COLOR_FIXTURES: readonly ColorFixture[] = Object.freeze([
  { code: COLOR_CODES.BLACK, hex: '#111111', labels: { vi: 'Đen', en: 'Black' } },
  { code: COLOR_CODES.WHITE, hex: '#FFFFFF', labels: { vi: 'Trắng', en: 'White' } },
  { code: COLOR_CODES.BLUE, hex: '#1E40AF', labels: { vi: 'Xanh' } },
]);

/** Product names are Vietnamese on purpose: they exercise accent-insensitive search. */
export const PRODUCT_FIXTURES: readonly ProductFixture[] = Object.freeze([
  {
    text: {
      vi: {
        slug: PRODUCT_SLUGS.RUNNING_SHOE,
        name: 'Giày chạy bộ Aero 1',
        description: 'Giày nhẹ và êm cho chạy đường dài',
      },
      en: {
        slug: PRODUCT_SLUGS_EN.RUNNING_SHOE,
        name: 'Aero 1 Running Shoes',
        description: 'Light and cushioned shoes for long-distance running',
      },
    },
    gender: 'men',
    basePrice: 1_500_000,
    brand: BRAND_SLUGS.AEROFLEX,
    category: CATEGORY_SLUGS.RUNNING_SHOES,
    sports: [SPORT_SLUGS.RUNNING],
    variants: [
      { size: '41', colorCode: COLOR_CODES.BLACK, stockQuantity: 5 },
      { size: '42', colorCode: COLOR_CODES.BLACK, stockQuantity: 0 },
      { size: '42', colorCode: COLOR_CODES.WHITE, price: 1_800_000, stockQuantity: 3 },
    ],
    images: [
      { url: 'https://img.example.com/aero-1-side.jpg', position: 1, alt: 'Mặt bên giày Aero 1' },
      { url: 'https://img.example.com/aero-1-main.jpg', position: 0 },
    ],
    createdAt: new Date('2026-01-01T00:00:00Z'),
  },
  {
    text: {
      vi: {
        slug: PRODUCT_SLUGS.GYM_TEE,
        name: 'Áo thun tập gym',
        description: 'Vải thoáng khí, nhanh khô',
      },
      en: {
        slug: PRODUCT_SLUGS_EN.GYM_TEE,
        name: 'Gym T-Shirt',
        description: 'Breathable, quick-drying fabric',
      },
    },
    gender: 'women',
    basePrice: 300_000,
    brand: BRAND_SLUGS.STRIDEX,
    category: CATEGORY_SLUGS.APPAREL,
    variants: [
      { size: 'S', colorCode: COLOR_CODES.BLACK, stockQuantity: 10 },
      { size: 'M', colorCode: COLOR_CODES.BLUE, stockQuantity: 2 },
    ],
    images: [{ url: 'https://img.example.com/gym-tee.jpg', position: 0 }],
    createdAt: new Date('2026-02-01T00:00:00Z'),
  },
  {
    text: {
      vi: { slug: PRODUCT_SLUGS.FOOTBALL_SHORTS, name: 'Quần short bóng đá' },
      en: { slug: PRODUCT_SLUGS_EN.FOOTBALL_SHORTS, name: 'Football Shorts' },
    },
    gender: 'men',
    basePrice: 250_000,
    brand: BRAND_SLUGS.STRIDEX,
    category: CATEGORY_SLUGS.APPAREL,
    sports: [SPORT_SLUGS.FOOTBALL, SPORT_SLUGS.BADMINTON],
    variants: [{ size: 'M', colorCode: COLOR_CODES.WHITE, stockQuantity: 7 }],
    createdAt: new Date('2026-03-01T00:00:00Z'),
  },
  {
    text: { vi: { slug: PRODUCT_SLUGS.SOCKS, name: 'Tất thể thao' } },
    gender: 'unisex',
    basePrice: 90_000,
    brand: BRAND_SLUGS.AEROFLEX,
    category: CATEGORY_SLUGS.APPAREL,
    createdAt: new Date('2026-04-01T00:00:00Z'),
  },
  {
    text: {
      vi: { slug: PRODUCT_SLUGS.DRAFT, name: 'Giày chạy bộ bản nháp' },
      en: { slug: PRODUCT_SLUGS_EN.DRAFT, name: 'Draft Running Shoes' },
    },
    gender: 'men',
    status: 'draft',
    basePrice: 999_000,
    brand: BRAND_SLUGS.AEROFLEX,
    category: CATEGORY_SLUGS.RUNNING_SHOES,
    variants: [{ size: '42', colorCode: COLOR_CODES.BLACK, stockQuantity: 1 }],
    createdAt: new Date('2026-05-01T00:00:00Z'),
  },
  {
    text: {
      vi: { slug: PRODUCT_SLUGS.ARCHIVED, name: 'Giày chạy bộ ngừng bán' },
      en: { slug: PRODUCT_SLUGS_EN.ARCHIVED, name: 'Discontinued Running Shoes' },
    },
    gender: 'men',
    status: 'archived',
    basePrice: 888_000,
    brand: BRAND_SLUGS.AEROFLEX,
    category: CATEGORY_SLUGS.RUNNING_SHOES,
    variants: [{ size: '42', colorCode: COLOR_CODES.BLACK, stockQuantity: 1 }],
    createdAt: new Date('2026-06-01T00:00:00Z'),
  },
]);

/** Slugs of the products visible through the public API, newest first. */
export const PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST: readonly string[] = Object.freeze([
  PRODUCT_SLUGS.SOCKS,
  PRODUCT_SLUGS.FOOTBALL_SHORTS,
  PRODUCT_SLUGS.GYM_TEE,
  PRODUCT_SLUGS.RUNNING_SHOE,
]);

/** The same list as seen with `?lang=en`: SOCKS has no English slug, so it keeps its Vietnamese one. */
export const PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST_EN: readonly string[] = Object.freeze([
  PRODUCT_SLUGS.SOCKS,
  PRODUCT_SLUGS_EN.FOOTBALL_SHORTS,
  PRODUCT_SLUGS_EN.GYM_TEE,
  PRODUCT_SLUGS_EN.RUNNING_SHOE,
]);
