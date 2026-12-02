/** HTTP helpers and response shapes of the admin Excel product import tests. */
import type { Express } from 'express';
import request, { type Response } from 'supertest';
import {
  DRY_RUN_PARAM,
  IMPORT_FIELD_NAME,
  XLSX_MIME_TYPE,
} from '../../src/constants/admin-product-import.constants.js';
import { ROUTES } from '../../src/constants/routes.constants.js';
import { ADMIN_PRODUCTS_PATH } from './admin-test-context.js';

export const IMPORT_PATH = `${ADMIN_PRODUCTS_PATH}${ROUTES.ADMIN_PRODUCTS.IMPORT}`;
export const TEMPLATE_PATH = `${ADMIN_PRODUCTS_PATH}${ROUTES.ADMIN_PRODUCTS.IMPORT_TEMPLATE}`;
export const XLSX_FILE = { filename: 'products.xlsx', contentType: XLSX_MIME_TYPE } as const;

export interface PostImportOptions {
  readonly token?: string;
  readonly dryRun?: boolean;
  readonly filename?: string;
  readonly contentType?: string;
  readonly field?: string;
}

export function postImport(
  app: Express,
  file: Buffer | undefined,
  options: PostImportOptions = {},
): Promise<Response> {
  const query = options.dryRun === undefined ? '' : `?${DRY_RUN_PARAM}=${String(options.dryRun)}`;
  const pending = request(app).post(`${IMPORT_PATH}${query}`);
  if (options.token !== undefined) {
    pending.set('Authorization', `Bearer ${options.token}`);
  }
  return file === undefined
    ? pending.field('note', 'no file here')
    : pending.attach(options.field ?? IMPORT_FIELD_NAME, file, {
        filename: options.filename ?? XLSX_FILE.filename,
        contentType: options.contentType ?? XLSX_FILE.contentType,
      });
}

export interface ImportDetail {
  readonly path: string;
  readonly code?: string;
  readonly message: string;
  readonly context?: Readonly<Record<string, string | number>>;
}

export interface ImportErrorBody {
  readonly success: false;
  readonly error: { readonly code: string; readonly details?: readonly ImportDetail[] };
}

export interface ImportSuccessBody {
  readonly success: true;
  readonly data: {
    readonly dryRun: boolean;
    readonly created: number;
    readonly valid?: boolean;
    readonly summary?: {
      readonly products: number;
      readonly variants: number;
      readonly images: number;
    };
    readonly products?: readonly {
      readonly key: string;
      readonly row: number;
      readonly id: string;
      readonly slug: string;
    }[];
  };
}
