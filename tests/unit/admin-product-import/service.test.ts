/** The import pipeline end to end on real .xlsx bytes, with a fake catalog/repository (no DB). */
import { describe, expect, it } from 'vitest';
import {
  IMPORT_DETAIL_CODES,
  IMPORT_LIMITS,
} from '../../../src/constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { AppError } from '../../../src/lib/errors/app-error.js';
import { createProductImportService } from '../../../src/modules/admin-product-import/admin-product-import.service.js';
import type {
  CatalogLookup,
  ImportItem,
  LookupRequest,
  ProductImportRepository,
} from '../../../src/modules/admin-product-import/admin-product-import.types.js';
import {
  BRAND_SLUGS,
  CATEGORY_SLUGS,
  COLOR_CODES,
  SPORT_SLUGS,
} from '../../helpers/catalog-fixture-data.js';
import { PNG_BYTES } from '../../helpers/image-fixtures.js';
import {
  buildXlsx,
  IMPORT_FIXTURE,
  manyVariantRows,
  productRows,
  validImportSheets,
  variantRows,
  withCell,
} from '../../helpers/xlsx-builder.js';

const idOf = (slug: string): string => `id-${slug}`;
const asMap = (slugs: readonly string[]): ReadonlyMap<string, string> =>
  new Map(slugs.map((slug) => [slug, idOf(slug)]));

interface FakeRepository extends ProductImportRepository {
  readonly lookups: LookupRequest[];
  readonly imports: (readonly ImportItem[])[];
}

function createFakeRepository(existingSkus: readonly string[] = []): FakeRepository {
  const brands = asMap(Object.values(BRAND_SLUGS));
  const categories = asMap(Object.values(CATEGORY_SLUGS));
  const sports = asMap(Object.values(SPORT_SLUGS));
  const colors = new Set<string>(Object.values(COLOR_CODES));
  const lookups: LookupRequest[] = [];
  const imports: (readonly ImportItem[])[] = [];
  const pick = <T>(source: ReadonlyMap<string, T>, keys: readonly string[]) =>
    new Map(
      keys.flatMap((key): [string, T][] => {
        const value = source.get(key);
        return value === undefined ? [] : [[key, value]];
      }),
    );

  return {
    lookups,
    imports,
    lookup(request): Promise<CatalogLookup> {
      lookups.push(request);
      return Promise.resolve({
        brands: pick(brands, request.brands),
        categories: pick(categories, request.categories),
        sports: pick(sports, request.sports),
        colors: new Set(request.colors.filter((code) => colors.has(code))),
        existingSkus: new Set(request.skus.filter((sku) => existingSkus.includes(sku))),
        existingSlugs: new Set<string>(),
      });
    },
    importProducts(items) {
      imports.push(items);
      return Promise.resolve(
        items.map((item, index) => ({
          id: `product-${index}`,
          slug: item.input.slug ?? `slug-${index}`,
        })),
      );
    },
  };
}

function serviceWith(repository: ProductImportRepository) {
  return createProductImportService({
    repository,
    options: {
      getOptions: () => Promise.reject(new Error('not used')),
    },
  });
}

async function failure(promise: Promise<object>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected a failure');
}

describe('ProductImportService.importWorkbook', () => {
  it('dry run: validates everything and writes nothing', async () => {
    const repository = createFakeRepository();
    const result = await serviceWith(repository).importWorkbook(
      { buffer: await buildXlsx(validImportSheets()) },
      { dryRun: true },
    );

    expect(result).toEqual({
      dryRun: true,
      created: 0,
      valid: true,
      summary: { products: 2, variants: 3, images: 2 },
      warnings: [],
    });
    expect(repository.lookups).toHaveLength(1);
    expect(repository.imports).toEqual([]);
  });

  it('imports every product in file order with resolved references', async () => {
    const repository = createFakeRepository();
    const result = await serviceWith(repository).importWorkbook(
      { buffer: await buildXlsx(validImportSheets()) },
      { dryRun: false },
    );

    expect(result).toMatchObject({
      dryRun: false,
      created: 2,
      products: [
        { key: IMPORT_FIXTURE.KEY_A, row: 2, id: 'product-0' },
        { key: IMPORT_FIXTURE.KEY_B, row: 3, id: 'product-1', slug: IMPORT_FIXTURE.SLUG_B },
      ],
    });
    const [first] = repository.imports[0] ?? [];
    expect(first?.references).toEqual({
      brandId: idOf(BRAND_SLUGS.AEROFLEX),
      categoryId: idOf(CATEGORY_SLUGS.RUNNING_SHOES),
      sportIds: [idOf(SPORT_SLUGS.RUNNING), idOf(SPORT_SLUGS.FOOTBALL)],
      details: [],
    });
    expect(first?.input.variants.map((variant) => variant.sku)).toEqual([
      IMPORT_FIXTURE.SKU_A1,
      IMPORT_FIXTURE.SKU_A2,
    ]);
  });

  it('answers 422 IMPORT_VALIDATION_FAILED with the cell of an unknown reference', async () => {
    const variants = withCell(variantRows(), 2, 3, 'purple');
    const error = await failure(
      serviceWith(createFakeRepository()).importWorkbook(
        { buffer: await buildXlsx(validImportSheets({ variants })) },
        { dryRun: true },
      ),
    );

    expect(error.statusCode).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(error.code).toBe(ERROR_CODES.IMPORT_VALIDATION_FAILED);
    expect(error.details).toEqual([
      {
        path: 'variants!D3',
        message: expect.any(String) as string,
        code: IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND,
        context: { sheet: 'variants', row: 3, column: 'D', key: IMPORT_FIXTURE.KEY_A },
      },
    ]);
  });

  it('reports unreadable cells, schema issues and unknown brands together', async () => {
    const products = withCell(
      withCell(productRows(), 1, 6, { formula: '1+1', result: 2 }),
      2,
      7,
      'unknown-brand',
    );
    const error = await failure(
      serviceWith(createFakeRepository()).importWorkbook(
        { buffer: await buildXlsx(validImportSheets({ products })) },
        { dryRun: false },
      ),
    );
    expect(error.details?.map((detail) => [detail.path, detail.code])).toEqual(
      expect.arrayContaining([
        ['products!G2', IMPORT_DETAIL_CODES.INVALID_CELL_FORMULA],
        ['products!H3', IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND],
      ]),
    );
  });

  it('answers 409 IMPORT_CONFLICT with the row of a sku that already exists', async () => {
    const repository = createFakeRepository([IMPORT_FIXTURE.SKU_B1]);
    const error = await failure(
      serviceWith(repository).importWorkbook(
        { buffer: await buildXlsx(validImportSheets()) },
        { dryRun: false },
      ),
    );

    expect(error.statusCode).toBe(HTTP_STATUS.CONFLICT);
    expect(error.code).toBe(ERROR_CODES.IMPORT_CONFLICT);
    expect(error.details).toEqual([
      expect.objectContaining({ path: 'variants!B4', code: IMPORT_DETAIL_CODES.ALREADY_EXISTS }),
    ]);
    expect(repository.imports).toEqual([]);
  });

  it('lists at most MAX_DETAILS problems and says how many there were', async () => {
    const count = IMPORT_LIMITS.MAX_DETAILS + 50;
    const variants = manyVariantRows('NO-SUCH-PRODUCT', count);
    const error = await failure(
      serviceWith(createFakeRepository()).importWorkbook(
        { buffer: await buildXlsx(validImportSheets({ variants })) },
        { dryRun: true },
      ),
    );

    const details = error.details ?? [];
    expect(details).toHaveLength(IMPORT_LIMITS.MAX_DETAILS + 1);
    expect(details.at(-1)).toMatchObject({
      code: IMPORT_DETAIL_CODES.DETAILS_TRUNCATED,
      // every orphan variant row plus the two products that are left without variants
      context: { total: count + 2, shown: IMPORT_LIMITS.MAX_DETAILS },
    });
  });

  it('reports a file without any product row', async () => {
    const error = await failure(
      serviceWith(createFakeRepository()).importWorkbook(
        {
          buffer: await buildXlsx(
            validImportSheets({
              products: [productRows()[0] ?? []],
              variants: [variantRows()[0] ?? []],
            }),
          ),
        },
        { dryRun: true },
      ),
    );
    expect(error.code).toBe(ERROR_CODES.IMPORT_VALIDATION_FAILED);
    expect(error.details?.[0]?.path).toBe('products!2:2');
  });

  it('warns about unknown columns and still imports', async () => {
    const products = productRows().map((row, index) => [...row, index === 0 ? 'note' : 'x']);
    const result = await serviceWith(createFakeRepository()).importWorkbook(
      { buffer: await buildXlsx(validImportSheets({ products })) },
      { dryRun: true },
    );
    expect(result.warnings).toEqual([
      { path: 'products!K1', message: expect.any(String) as string },
    ]);
  });

  it('answers 400 UPLOAD_FILE_REQUIRED without a file', async () => {
    const error = await failure(
      serviceWith(createFakeRepository()).importWorkbook(undefined, { dryRun: false }),
    );
    expect(error.statusCode).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(error.code).toBe(ERROR_CODES.UPLOAD_FILE_REQUIRED);
  });

  it('answers 415 IMPORT_INVALID_FILE for content that is not a workbook', async () => {
    const error = await failure(
      serviceWith(createFakeRepository()).importWorkbook({ buffer: PNG_BYTES }, { dryRun: false }),
    );
    expect(error.statusCode).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect(error.code).toBe(ERROR_CODES.IMPORT_INVALID_FILE);
  });
});
