import { z } from 'zod';
import { BATCH_UPLOAD_FIELD_NAME } from '../../constants/admin-uploads.constants.js';
import { API_PREFIX, ROUTES } from '../../constants/routes.constants.js';
import {
  SEED_IMAGES_HTTP,
  SEED_IMAGES_LIMITS,
  SEED_IMAGES_MESSAGES,
} from '../../constants/seed-images.constants.js';

const loginSchema = z.object({ data: z.object({ accessToken: z.string() }) });

const productItemSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  gender: z.string(),
  category: z.object({ slug: z.string() }),
});
const listSchema = z.object({
  data: z.object({
    items: z.array(productItemSchema),
    pagination: z.object({ totalPages: z.number() }),
  }),
});
const detailSchema = z.object({
  data: z.object({ product: z.object({ images: z.array(z.object({ url: z.string() })) }) }),
});
const uploadSchema = z.object({ data: z.object({ urls: z.array(z.string()) }) });

export type AdminProductItem = z.infer<typeof productItemSchema>;

export interface UploadFile {
  readonly filename: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

export interface GalleryImage {
  readonly url: string;
  readonly alt: string;
  readonly position: number;
}

export class SeedApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(`${message} (HTTP ${String(status)})`);
    this.name = 'SeedApiError';
  }
}

export interface SeedApiClient {
  login(email: string, password: string): Promise<string>;
  listProducts(token: string): Promise<readonly AdminProductItem[]>;
  getImageUrls(token: string, productId: string): Promise<readonly string[]>;
  uploadImages(token: string, files: readonly UploadFile[]): Promise<readonly string[]>;
  replaceImages(token: string, productId: string, images: readonly GalleryImage[]): Promise<void>;
}

async function send(url: string, init: RequestInit, failure: string): Promise<Response> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new SeedApiError(`${failure}: ${await response.text()}`, response.status);
  }
  return response;
}

function authHeaders(token: string): Record<string, string> {
  return { authorization: `${SEED_IMAGES_HTTP.BEARER} ${token}` };
}

function jsonHeaders(token?: string): Record<string, string> {
  const base = { 'content-type': SEED_IMAGES_HTTP.JSON };
  return token === undefined ? base : { ...base, ...authHeaders(token) };
}

export function createSeedApiClient(baseUrl: string): SeedApiClient {
  const api = `${baseUrl}${API_PREFIX}`;
  const productsUrl = `${api}${ROUTES.ADMIN_PRODUCTS.BASE}`;

  return {
    async login(email, password) {
      const response = await send(
        `${api}${ROUTES.AUTH.BASE}${ROUTES.AUTH.LOGIN}`,
        { method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ email, password }) },
        SEED_IMAGES_MESSAGES.LOGIN_FAILED,
      );
      return loginSchema.parse(await response.json()).data.accessToken;
    },

    async listProducts(token) {
      const items: AdminProductItem[] = [];
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages) {
        const url = `${productsUrl}?page=${String(page)}&limit=${String(SEED_IMAGES_LIMITS.LIST_LIMIT)}`;
        const response = await send(
          url,
          { headers: authHeaders(token) },
          SEED_IMAGES_MESSAGES.REQUEST_FAILED,
        );
        const { data } = listSchema.parse(await response.json());
        items.push(...data.items);
        totalPages = data.pagination.totalPages;
        page += 1;
      }
      return items;
    },

    async getImageUrls(token, productId) {
      const response = await send(
        `${productsUrl}/${productId}`,
        { headers: authHeaders(token) },
        SEED_IMAGES_MESSAGES.REQUEST_FAILED,
      );
      const { product } = detailSchema.parse(await response.json()).data;
      return product.images.map((image) => image.url);
    },

    async uploadImages(token, files) {
      const form = new FormData();
      for (const file of files) {
        form.append(
          BATCH_UPLOAD_FIELD_NAME,
          new Blob([file.bytes], { type: file.mimeType }),
          file.filename,
        );
      }
      const response = await send(
        `${api}${ROUTES.ADMIN_UPLOADS.BASE}${ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES_BATCH}`,
        {
          method: 'POST',
          headers: authHeaders(token),
          body: form,
          signal: AbortSignal.timeout(SEED_IMAGES_LIMITS.UPLOAD_TIMEOUT_MS),
        },
        SEED_IMAGES_MESSAGES.REQUEST_FAILED,
      );
      const { urls } = uploadSchema.parse(await response.json()).data;
      if (urls.length !== files.length) {
        throw new Error(SEED_IMAGES_MESSAGES.UPLOAD_COUNT_MISMATCH);
      }
      return urls;
    },

    async replaceImages(token, productId, images) {
      await send(
        `${productsUrl}/${productId}`,
        { method: 'PATCH', headers: jsonHeaders(token), body: JSON.stringify({ images }) },
        SEED_IMAGES_MESSAGES.REQUEST_FAILED,
      );
    },
  };
}
