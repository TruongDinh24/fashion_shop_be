/** Paths, a tiny authenticated client and response shapes of the admin attribute integration tests. */
import type { Express } from 'express';
import request, { type Test } from 'supertest';
import { API_PREFIX, ROUTES } from '../../src/constants/routes.constants.js';

export const ADMIN_PATHS = Object.freeze({
  BRANDS: `${API_PREFIX}${ROUTES.ADMIN_BRANDS.BASE}`,
  CATEGORIES: `${API_PREFIX}${ROUTES.ADMIN_CATEGORIES.BASE}`,
  SPORTS: `${API_PREFIX}${ROUTES.ADMIN_SPORTS.BASE}`,
  COLORS: `${API_PREFIX}${ROUTES.ADMIN_COLORS.BASE}`,
  OPTIONS: `${API_PREFIX}${ROUTES.ADMIN_CATALOG.BASE}${ROUTES.ADMIN_CATALOG.OPTIONS}`,
  PRODUCTS: `${API_PREFIX}${ROUTES.ADMIN_PRODUCTS.BASE}`,
} as const);

export const PUBLIC_PATHS = Object.freeze({
  FILTERS: `${API_PREFIX}${ROUTES.CATALOG.BASE}${ROUTES.CATALOG.FILTERS}`,
  PRODUCTS: `${API_PREFIX}${ROUTES.PRODUCTS.BASE}`,
} as const);

export const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

export interface AdminClient {
  get(path: string): Test;
  post(path: string, body: object): Test;
  patch(path: string, body: object): Test;
  delete(path: string): Test;
}

/** Calls with `Authorization: Bearer <token>` already set. */
export function adminClient(app: Express, token: string): AdminClient {
  const bearer = `Bearer ${token}`;
  return {
    get: (path) => request(app).get(path).set('Authorization', bearer),
    post: (path, body) => request(app).post(path).set('Authorization', bearer).send(body),
    patch: (path, body) => request(app).patch(path).set('Authorization', bearer).send(body),
    delete: (path) => request(app).delete(path).set('Authorization', bearer),
  };
}

export interface ErrorBody {
  readonly success: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: readonly {
      readonly path: string;
      readonly message: string;
      readonly code?: string;
    }[];
  };
}

export interface BrandJson {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly productCount: number;
  readonly createdAt: string;
}

export interface NameSlugJson {
  readonly name: string;
  readonly slug: string;
}

export interface TranslationsJson {
  readonly vi: NameSlugJson;
  readonly en: NameSlugJson | null;
}

export interface CategoryJson {
  readonly id: string;
  readonly parentId: string | null;
  readonly sortOrder: number;
  readonly translations: TranslationsJson;
  readonly productCount: number;
  readonly childCount: number;
}

export interface SportJson {
  readonly id: string;
  readonly translations: TranslationsJson;
  readonly productCount: number;
}

export interface ColorJson {
  readonly code: string;
  readonly hex: string | null;
  readonly labels: { readonly vi: string; readonly en: string | null };
  readonly variantCount: number;
}

export interface ItemBody<TKey extends string, TItem> {
  readonly success: boolean;
  readonly data: Readonly<Record<TKey, TItem>>;
}

export interface ListBody<TItem> {
  readonly success: boolean;
  readonly data: { readonly items: readonly TItem[] };
}

export interface FiltersBody {
  readonly data: {
    readonly categories: readonly {
      readonly name: string;
      readonly slug: string;
      readonly children: readonly NameSlugJson[];
    }[];
    readonly brands: readonly NameSlugJson[];
    readonly sports: readonly NameSlugJson[];
    readonly colors: readonly { readonly code: string; readonly label: string }[];
    readonly sizes: readonly string[];
  };
}

export interface ProductListBody {
  readonly data: {
    readonly items: readonly { readonly slug: string }[];
    readonly pagination: { readonly total: number };
  };
}

export interface OptionsBody {
  readonly success: boolean;
  readonly data: {
    readonly brands: readonly {
      readonly id: string;
      readonly name: string;
      readonly slug: string;
    }[];
    readonly categories: readonly {
      readonly id: string;
      readonly translations: TranslationsJson;
      readonly children: readonly {
        readonly id: string;
        readonly translations: TranslationsJson;
      }[];
    }[];
    readonly sports: readonly { readonly id: string; readonly translations: TranslationsJson }[];
    readonly colors: readonly {
      readonly code: string;
      readonly hex: string | null;
      readonly labels: { readonly vi: string; readonly en: string | null };
    }[];
    readonly sizes: readonly string[];
    readonly genders: readonly string[];
    readonly statuses: readonly string[];
    readonly sorts: readonly string[];
  };
}
