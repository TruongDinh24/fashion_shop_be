import type { Pool } from 'pg';
import { LOCALES, type Locale } from '../../src/constants/catalog.constants.js';
import { createDatabase, type Database } from '../../src/db/client.js';
import {
  brands,
  categories,
  categoryTranslations,
  colors,
  colorTranslations,
  productImages,
  productSports,
  productTranslations,
  productVariants,
  products,
  sports,
  sportTranslations,
} from '../../src/db/schema/index.js';
import {
  BRAND_SLUGS,
  CATEGORY_FIXTURES,
  COLOR_FIXTURES,
  PRODUCT_FIXTURES,
  SPORT_FIXTURES,
  type ProductFixture,
  type Translated,
} from './catalog-fixture-data.js';

export * from './catalog-fixture-data.js';

/** Removes every catalog row, translations included. */
export async function truncateCatalog(pool: Pool): Promise<void> {
  await pool.query(
    'TRUNCATE TABLE product_translations, category_translations, sport_translations, color_translations, colors, product_sports, product_images, product_variants, products, sports, categories, brands RESTART IDENTITY CASCADE',
  );
}

type IdsBySlug = ReadonlyMap<string, string>;

interface TranslationRow<TText> {
  readonly locale: Locale;
  readonly text: TText;
}

/** One row per language the fixture is actually translated into. */
function translationRows<TText>(translated: Translated<TText>): readonly TranslationRow<TText>[] {
  return LOCALES.flatMap((locale) => {
    const text = translated[locale];
    return text === undefined ? [] : [{ locale, text }];
  });
}

function requireId(ids: IdsBySlug, slug: string): string {
  const id = ids.get(slug);
  if (id === undefined) {
    throw new Error(`Fixture references unknown slug: ${slug}`);
  }
  return id;
}

async function insertColors(db: Database): Promise<void> {
  await db.insert(colors).values(COLOR_FIXTURES.map(({ code, hex }) => ({ code, hex })));
  await db.insert(colorTranslations).values(
    COLOR_FIXTURES.flatMap((color) =>
      translationRows(color.labels).map(({ locale, text }) => ({
        colorCode: color.code,
        locale,
        label: text,
      })),
    ),
  );
}

async function insertCategories(db: Database): Promise<IdsBySlug> {
  const idsByViSlug = new Map<string, string>();
  for (const fixture of CATEGORY_FIXTURES) {
    const [category] = await db
      .insert(categories)
      .values({
        parentId: fixture.parent === undefined ? null : requireId(idsByViSlug, fixture.parent),
      })
      .returning({ id: categories.id });
    if (category === undefined) {
      throw new Error(`Failed to insert category ${fixture.vi.slug}`);
    }
    idsByViSlug.set(fixture.vi.slug, category.id);
    await db.insert(categoryTranslations).values(
      translationRows(fixture).map(({ locale, text }) => ({
        categoryId: category.id,
        locale,
        name: text.name,
        slug: text.slug,
      })),
    );
  }
  return idsByViSlug;
}

async function insertSports(db: Database): Promise<IdsBySlug> {
  const idsByViSlug = new Map<string, string>();
  for (const fixture of SPORT_FIXTURES) {
    const [sport] = await db.insert(sports).values({}).returning({ id: sports.id });
    if (sport === undefined) {
      throw new Error(`Failed to insert sport ${fixture.vi.slug}`);
    }
    idsByViSlug.set(fixture.vi.slug, sport.id);
    await db.insert(sportTranslations).values(
      translationRows(fixture).map(({ locale, text }) => ({
        sportId: sport.id,
        locale,
        name: text.name,
        slug: text.slug,
      })),
    );
  }
  return idsByViSlug;
}

async function insertTaxonomy(db: Database): Promise<{
  readonly brandIds: IdsBySlug;
  readonly categoryIds: IdsBySlug;
  readonly sportIds: IdsBySlug;
}> {
  const brandRows = await db
    .insert(brands)
    .values([
      { name: 'Aeroflex', slug: BRAND_SLUGS.AEROFLEX },
      { name: 'Stridex', slug: BRAND_SLUGS.STRIDEX },
    ])
    .returning();
  await insertColors(db);

  return {
    brandIds: new Map(brandRows.map((row) => [row.slug, row.id])),
    categoryIds: await insertCategories(db),
    sportIds: await insertSports(db),
  };
}

async function insertProduct(
  db: Database,
  fixture: ProductFixture,
  brandId: string,
  categoryId: string,
): Promise<string> {
  const [product] = await db
    .insert(products)
    .values({
      gender: fixture.gender,
      status: fixture.status ?? 'active',
      basePrice: fixture.basePrice,
      brandId,
      categoryId,
      createdAt: fixture.createdAt,
    })
    .returning({ id: products.id });
  if (product === undefined) {
    throw new Error(`Failed to insert fixture ${fixture.text.vi.slug}`);
  }
  await db.insert(productTranslations).values(
    translationRows(fixture.text).map(({ locale, text }) => ({
      productId: product.id,
      locale,
      name: text.name,
      slug: text.slug,
      description: text.description ?? '',
    })),
  );
  return product.id;
}

/** Inserts brands, colors, a 2-level category tree, sports and PRODUCT_FIXTURES (with translations). */
export async function insertCatalogFixtures(pool: Pool): Promise<void> {
  const db = createDatabase(pool);
  const { brandIds, categoryIds, sportIds } = await insertTaxonomy(db);

  for (const fixture of PRODUCT_FIXTURES) {
    const productId = await insertProduct(
      db,
      fixture,
      requireId(brandIds, fixture.brand),
      requireId(categoryIds, fixture.category),
    );

    const variants = fixture.variants ?? [];
    if (variants.length > 0) {
      await db.insert(productVariants).values(
        variants.map((variant) => ({
          productId,
          sku: `${fixture.text.vi.slug}-${variant.size}-${variant.colorCode}`,
          size: variant.size,
          colorCode: variant.colorCode,
          price: variant.price ?? null,
          stockQuantity: variant.stockQuantity ?? 0,
        })),
      );
    }

    const images = fixture.images ?? [];
    if (images.length > 0) {
      await db.insert(productImages).values(
        images.map((image) => ({
          productId,
          url: image.url,
          position: image.position,
          ...(image.alt === undefined ? {} : { alt: image.alt }),
        })),
      );
    }

    const linkedSports = fixture.sports ?? [];
    if (linkedSports.length > 0) {
      await db
        .insert(productSports)
        .values(linkedSports.map((slug) => ({ productId, sportId: requireId(sportIds, slug) })));
    }
  }
}
