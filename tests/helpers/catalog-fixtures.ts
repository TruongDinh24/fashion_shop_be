import type { Pool } from 'pg';
import { createDatabase, type Database } from '../../src/db/client.js';
import {
  brands,
  categories,
  colors,
  productImages,
  productSports,
  productVariants,
  products,
  sports,
} from '../../src/db/schema/index.js';
import {
  BRAND_SLUGS,
  CATEGORY_FIXTURES,
  COLOR_FIXTURES,
  PRODUCT_FIXTURES,
  SPORT_FIXTURES,
  type ProductFixture,
} from './catalog-fixture-data.js';

export * from './catalog-fixture-data.js';

/** Removes every catalog row. */
export async function truncateCatalog(pool: Pool): Promise<void> {
  await pool.query(
    'TRUNCATE TABLE colors, product_sports, product_images, product_variants, products, sports, categories, brands RESTART IDENTITY CASCADE',
  );
}

type IdsBySlug = ReadonlyMap<string, string>;

function requireId(ids: IdsBySlug, slug: string): string {
  const id = ids.get(slug);
  if (id === undefined) {
    throw new Error(`Fixture references unknown slug: ${slug}`);
  }
  return id;
}

async function insertCategories(db: Database): Promise<IdsBySlug> {
  const idsBySlug = new Map<string, string>();
  for (const fixture of CATEGORY_FIXTURES) {
    const [category] = await db
      .insert(categories)
      .values({
        name: fixture.name,
        slug: fixture.slug,
        parentId: fixture.parent === undefined ? null : requireId(idsBySlug, fixture.parent),
      })
      .returning({ id: categories.id });
    if (category === undefined) {
      throw new Error(`Failed to insert category ${fixture.slug}`);
    }
    idsBySlug.set(fixture.slug, category.id);
  }
  return idsBySlug;
}

async function insertSports(db: Database): Promise<IdsBySlug> {
  const rows = await db
    .insert(sports)
    .values(SPORT_FIXTURES.map(({ name, slug }) => ({ name, slug })))
    .returning({ id: sports.id, slug: sports.slug });
  return new Map(rows.map((row) => [row.slug, row.id]));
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
  await db
    .insert(colors)
    .values(COLOR_FIXTURES.map(({ code, hex, label }) => ({ code, hex, label })));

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
      name: fixture.name,
      slug: fixture.slug,
      description: fixture.description ?? '',
      gender: fixture.gender,
      status: fixture.status ?? 'active',
      basePrice: fixture.basePrice,
      brandId,
      categoryId,
      createdAt: fixture.createdAt,
    })
    .returning({ id: products.id });
  if (product === undefined) {
    throw new Error(`Failed to insert fixture ${fixture.slug}`);
  }
  return product.id;
}

/** Inserts brands, colors, a 2-level category tree, sports and PRODUCT_FIXTURES. */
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
          sku: `${fixture.slug}-${variant.size}-${variant.colorCode}`,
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
