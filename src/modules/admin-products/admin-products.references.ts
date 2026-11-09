import { and, eq, inArray } from 'drizzle-orm';
import {
  ADMIN_PRODUCT_MESSAGES,
  REFERENCE_ERROR_CODE,
  REFERENCE_FIELDS,
} from '../../constants/admin-products.constants.js';
import { DEFAULT_LOCALE } from '../../constants/catalog.constants.js';
import { brands, categoryTranslations, colors, sportTranslations } from '../../db/schema/index.js';
import { ISSUE_PATH_SEPARATOR } from '../../constants/app.constants.js';
import { UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import type { ErrorDetail } from '../../types/api-response.types.js';
import type { ImageInput, VariantInput } from './admin-products.schemas.js';
import type { Queryable } from './admin-products.types.js';

/** Entities named in a request, by the identifiers a client uses. */
export interface ReferenceRequest {
  /** Brand slug (language-neutral). */
  readonly brand?: string | undefined;
  /** Category slug in the default language. */
  readonly category?: string | undefined;
  /** Sport slugs in the default language. */
  readonly sports?: readonly string[] | undefined;
  /** Variants whose color codes must exist. */
  readonly variants?: readonly Pick<VariantInput, 'color'>[] | undefined;
}

export interface ResolvedReferences {
  readonly brandId: string | undefined;
  readonly categoryId: string | undefined;
  /** In the order of `ReferenceRequest.sports`. */
  readonly sportIds: readonly string[];
  readonly details: readonly ErrorDetail[];
}

/** One problem at a body path, e.g. `['variants', 1, 'color']` -> `variants.1.color`. */
export function referenceDetail(
  path: readonly (string | number)[],
  message: string,
  code: string = REFERENCE_ERROR_CODE,
): ErrorDetail {
  return Object.freeze({ path: path.join(ISSUE_PATH_SEPARATOR), message, code });
}

async function findBrandId(db: Queryable, slug: string | undefined): Promise<string | undefined> {
  if (slug === undefined) {
    return undefined;
  }
  const [row] = await db
    .select({ id: brands.id })
    .from(brands)
    .where(eq(brands.slug, slug))
    .limit(1);
  return row?.id;
}

async function findCategoryId(
  db: Queryable,
  slug: string | undefined,
): Promise<string | undefined> {
  if (slug === undefined) {
    return undefined;
  }
  const [row] = await db
    .select({ id: categoryTranslations.categoryId })
    .from(categoryTranslations)
    .where(
      and(eq(categoryTranslations.locale, DEFAULT_LOCALE), eq(categoryTranslations.slug, slug)),
    )
    .limit(1);
  return row?.id;
}

async function findSportIds(
  db: Queryable,
  slugs: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (slugs.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({ id: sportTranslations.sportId, slug: sportTranslations.slug })
    .from(sportTranslations)
    .where(
      and(eq(sportTranslations.locale, DEFAULT_LOCALE), inArray(sportTranslations.slug, slugs)),
    );
  return new Map(rows.map((row) => [row.slug, row.id]));
}

async function findColorCodes(
  db: Queryable,
  codes: readonly string[],
): Promise<ReadonlySet<string>> {
  if (codes.length === 0) {
    return new Set();
  }
  const rows = await db
    .select({ code: colors.code })
    .from(colors)
    .where(inArray(colors.code, codes));
  return new Set(rows.map((row) => row.code));
}

/**
 * Look up everything the request refers to. Nothing is thrown here: unknown references come
 * back as `details`, so the caller can report them together with other problems.
 */
export async function resolveReferences(
  db: Queryable,
  request: ReferenceRequest,
): Promise<ResolvedReferences> {
  const sportSlugs = request.sports ?? [];
  const variants = request.variants ?? [];
  const [brandId, categoryId, sportIdBySlug, knownColors] = await Promise.all([
    findBrandId(db, request.brand),
    findCategoryId(db, request.category),
    findSportIds(db, sportSlugs),
    findColorCodes(db, [...new Set(variants.map((variant) => variant.color))]),
  ]);

  const details: ErrorDetail[] = [];
  if (request.brand !== undefined && brandId === undefined) {
    details.push(referenceDetail([REFERENCE_FIELDS.BRAND], ADMIN_PRODUCT_MESSAGES.UNKNOWN_BRAND));
  }
  if (request.category !== undefined && categoryId === undefined) {
    details.push(
      referenceDetail([REFERENCE_FIELDS.CATEGORY], ADMIN_PRODUCT_MESSAGES.UNKNOWN_CATEGORY),
    );
  }
  sportSlugs.forEach((slug, index) => {
    if (!sportIdBySlug.has(slug)) {
      details.push(
        referenceDetail([REFERENCE_FIELDS.SPORTS, index], ADMIN_PRODUCT_MESSAGES.UNKNOWN_SPORT),
      );
    }
  });
  variants.forEach((variant, index) => {
    if (!knownColors.has(variant.color)) {
      details.push(
        referenceDetail(
          [REFERENCE_FIELDS.VARIANTS, index, REFERENCE_FIELDS.VARIANT_COLOR],
          ADMIN_PRODUCT_MESSAGES.UNKNOWN_COLOR,
        ),
      );
    }
  });

  return Object.freeze({
    brandId,
    categoryId,
    sportIds: sportSlugs.flatMap((slug) => {
      const id = sportIdBySlug.get(slug);
      return id === undefined ? [] : [id];
    }),
    details,
  });
}

/** Images that name a variant sku the product will not have. */
export function findUnknownImageVariants(
  images: readonly Pick<ImageInput, 'variantSku'>[],
  knownSkus: ReadonlySet<string>,
): readonly ErrorDetail[] {
  return images.flatMap((image, index) =>
    image.variantSku === undefined || knownSkus.has(image.variantSku)
      ? []
      : [
          referenceDetail(
            [REFERENCE_FIELDS.IMAGES, index, REFERENCE_FIELDS.IMAGE_VARIANT],
            ADMIN_PRODUCT_MESSAGES.UNKNOWN_IMAGE_VARIANT,
          ),
        ],
  );
}

/** 422 with every problem found, or nothing when `details` is empty. */
export function assertNoUnknownReferences(details: readonly ErrorDetail[]): void {
  if (details.length > 0) {
    throw new UnprocessableEntityError({
      message: ADMIN_PRODUCT_MESSAGES.REFERENCE_NOT_FOUND,
      details,
    });
  }
}
