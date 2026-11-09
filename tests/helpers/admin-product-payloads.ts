/** Request bodies and response shapes shared by the admin-product integration tests. */
import { BRAND_SLUGS, CATEGORY_SLUGS, COLOR_CODES, SPORT_SLUGS } from './catalog-fixture-data.js';

export const NEW_PRODUCT = Object.freeze({
  VI_NAME: 'Giày chạy bộ Aero 9',
  VI_SLUG: 'giay-chay-bo-aero-9',
  EN_NAME: 'Aero 9 Running Shoes',
  EN_SLUG: 'aero-9-running-shoes',
  SKU_BLACK: 'AERO-9-42-BLK',
  SKU_WHITE: 'AERO-9-43-WHT',
  BASE_PRICE: 2_000_000,
  WHITE_PRICE: 2_200_000,
} as const);

export interface CreatePayload {
  readonly gender: string;
  readonly status?: string;
  readonly basePrice: number;
  readonly brand: string;
  readonly category: string;
  readonly translations: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly sports?: readonly string[];
  readonly variants?: readonly Readonly<Record<string, string | number | null>>[];
  readonly images?: readonly Readonly<Record<string, string | number>>[];
}

/** A complete, valid payload: two languages, two sports, two variants, two images. */
export function validCreatePayload(overrides: Partial<CreatePayload> = {}): CreatePayload {
  return {
    gender: 'men',
    basePrice: NEW_PRODUCT.BASE_PRICE,
    brand: BRAND_SLUGS.AEROFLEX,
    category: CATEGORY_SLUGS.RUNNING_SHOES,
    translations: {
      vi: { name: NEW_PRODUCT.VI_NAME, description: 'Nhẹ và êm cho chạy đường dài' },
      en: { name: NEW_PRODUCT.EN_NAME, description: 'Light and cushioned' },
    },
    sports: [SPORT_SLUGS.RUNNING, SPORT_SLUGS.FOOTBALL],
    variants: [
      {
        sku: NEW_PRODUCT.SKU_BLACK,
        size: '42',
        color: COLOR_CODES.BLACK,
        stockQuantity: 5,
      },
      {
        sku: NEW_PRODUCT.SKU_WHITE,
        size: '43',
        color: COLOR_CODES.WHITE,
        price: NEW_PRODUCT.WHITE_PRICE,
        stockQuantity: 0,
      },
    ],
    images: [
      { url: 'https://img.example.com/aero-9-1.jpg', alt: 'Mặt trước' },
      { url: 'products/aero-9/2.jpg', variantSku: NEW_PRODUCT.SKU_WHITE },
    ],
    ...overrides,
  };
}

export interface AdminDetailBody {
  readonly success: boolean;
  readonly data: {
    readonly product: {
      readonly id: string;
      readonly status: string;
      readonly gender: string;
      readonly currency: string;
      readonly basePrice: number;
      readonly brand: { readonly name: string; readonly slug: string };
      readonly category: { readonly name: string; readonly slug: string };
      readonly translations: {
        readonly vi: { readonly name: string; readonly slug: string; readonly description: string };
        readonly en: {
          readonly name: string;
          readonly slug: string;
          readonly description: string;
        } | null;
      };
      readonly sports: readonly { readonly name: string; readonly slug: string }[];
      readonly variants: readonly {
        readonly id: string;
        readonly sku: string;
        readonly size: string;
        readonly colorCode: string;
        readonly price: number | null;
        readonly effectivePrice: number;
        readonly stockQuantity: number;
      }[];
      readonly images: readonly {
        readonly id: string;
        readonly url: string;
        readonly alt: string;
        readonly position: number;
        readonly variantId: string | null;
        readonly variantSku: string | null;
      }[];
      readonly createdAt: string;
      readonly updatedAt: string;
    };
  };
}

export interface ErrorBody {
  readonly success: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: readonly { readonly path: string; readonly message: string }[];
  };
}

export interface AdminListBody {
  readonly success: boolean;
  readonly data: {
    readonly items: readonly {
      readonly id: string;
      readonly status: string;
      readonly name: string;
      readonly slug: string;
      readonly brand: { readonly slug: string };
      readonly category: { readonly slug: string };
      readonly basePrice: number;
    }[];
    readonly pagination: {
      readonly page: number;
      readonly limit: number;
      readonly total: number;
      readonly totalPages: number;
    };
  };
}
