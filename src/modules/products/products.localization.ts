import { and, eq, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DEFAULT_LOCALE, type Locale } from '../../constants/catalog.constants.js';
import {
  categoryTranslations,
  colorTranslations,
  productSports,
  productTranslations,
  productVariants,
  products,
  sportTranslations,
} from '../../db/schema/index.js';

/**
 * Translated text is read from two rows per entity: the requested language (LEFT JOIN, may be
 * missing) and the default language (INNER JOIN, always present). `coalesce(selected, default)`
 * is the fallback, applied per translation row (a row that exists is used as a whole).
 */
export const productDefault = alias(productTranslations, 'product_default');
export const productSelected = alias(productTranslations, 'product_selected');
export const categoryDefault = alias(categoryTranslations, 'category_default');
export const categorySelected = alias(categoryTranslations, 'category_selected');
export const sportDefault = alias(sportTranslations, 'sport_default');
export const sportSelected = alias(sportTranslations, 'sport_selected');
export const colorDefault = alias(colorTranslations, 'color_default');
export const colorSelected = alias(colorTranslations, 'color_selected');

/** Join conditions for the aliases above. */
export const joinOn = Object.freeze({
  productDefault: (): SQL | undefined =>
    and(eq(productDefault.productId, products.id), eq(productDefault.locale, DEFAULT_LOCALE)),
  productSelected: (locale: Locale): SQL | undefined =>
    and(eq(productSelected.productId, products.id), eq(productSelected.locale, locale)),
  categoryDefault: (): SQL | undefined =>
    and(
      eq(categoryDefault.categoryId, products.categoryId),
      eq(categoryDefault.locale, DEFAULT_LOCALE),
    ),
  categorySelected: (locale: Locale): SQL | undefined =>
    and(eq(categorySelected.categoryId, products.categoryId), eq(categorySelected.locale, locale)),
  sportDefault: (): SQL | undefined =>
    and(eq(sportDefault.sportId, productSports.sportId), eq(sportDefault.locale, DEFAULT_LOCALE)),
  sportSelected: (locale: Locale): SQL | undefined =>
    and(eq(sportSelected.sportId, productSports.sportId), eq(sportSelected.locale, locale)),
  colorDefault: (): SQL | undefined =>
    and(
      eq(colorDefault.colorCode, productVariants.colorCode),
      eq(colorDefault.locale, DEFAULT_LOCALE),
    ),
  colorSelected: (locale: Locale): SQL | undefined =>
    and(eq(colorSelected.colorCode, productVariants.colorCode), eq(colorSelected.locale, locale)),
} as const);

/** Localized columns (requested language, else default language). */
export const localized = Object.freeze({
  productName: sql<string>`coalesce(${productSelected.name}, ${productDefault.name})`,
  productSlug: sql<string>`coalesce(${productSelected.slug}, ${productDefault.slug})`,
  productDescription: sql<string>`coalesce(${productSelected.description}, ${productDefault.description})`,
  categoryName: sql<string>`coalesce(${categorySelected.name}, ${categoryDefault.name})`,
  categorySlug: sql<string>`coalesce(${categorySelected.slug}, ${categoryDefault.slug})`,
  sportName: sql<string>`coalesce(${sportSelected.name}, ${sportDefault.name})`,
  sportSlug: sql<string>`coalesce(${sportSelected.slug}, ${sportDefault.slug})`,
  /** Last resort is the color code, so a color without any label still renders. */
  colorLabel: sql<string>`coalesce(${colorSelected.label}, ${colorDefault.label}, ${productVariants.colorCode})`,
} as const);
