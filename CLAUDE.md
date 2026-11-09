# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

FashionShop REST API: Node.js 22, Express 5, TypeScript (strict, ESM), PostgreSQL via node-postgres + Drizzle ORM, zod for validation, pino for logging, `jose` for JWT. Currently contains the platform layer plus the modules `auth` (register/login/me), `health`, `products` and `catalog` (public, read-only catalog), `admin-products` (admin-only product CRUD), `admin-catalog` (admin-only brand/category/sport/color CRUD and form options) and `admin-uploads` (admin-only product image upload to Cloudinary).

## Commands

```bash
npm run dev                # tsx watch src/server.ts
npm run build              # tsc -p tsconfig.build.json -> dist/
npm run typecheck          # tsc --noEmit over src AND tests
npm run lint               # eslint (typescript-eslint strict-type-checked)
npm run format:check       # prettier

npm run test:unit          # no database needed
npm run test:integration   # needs a real Postgres (TEST_DATABASE_URL)
npm run test:coverage      # 80% gate on lines/branches/functions/statements; needs DB too

npx vitest run --project unit tests/unit/auth/password.test.ts   # single file
npx vitest run --project unit -t "test name"                     # single test by name

npm run db:generate        # diff src/db/schema -> new SQL file in src/db/migrations (commit it)
npm run db:migrate         # apply pending migrations to DATABASE_URL
npm run db:seed            # sample catalog (~20 products), idempotent, refuses NODE_ENV=production
npm run admin:hash -- '<password>'   # prints the scrypt hash for an admin INSERT (see README)
```

Vitest has two projects, `unit` (`tests/unit/**`) and `integration` (`tests/integration/**`, files run serially against one shared DB). Always pass `--project`, or `npm test` runs both.

## Environment

- Config is validated at boot by the zod schema in `src/config/env.schema.ts` (invalid config aborts the process). That file is the source of truth for env vars. `README.md` omits the auth ones: `JWT_SECRET` (required, min length in `auth.constants.ts`), `JWT_EXPIRES_IN`, `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX`. `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` are all-or-nothing: set all three or none (a partial set aborts boot; none keeps the server up and the upload endpoint answers 503 `STORAGE_NOT_CONFIGURED`).
- `.env` is gitignored and `.env.example` does not exist in the repo. Docker is optional: `docker-compose.yml` provides `postgres` (5432) and an ephemeral `postgres-test` (5433, tmpfs), but any local Postgres works if `DATABASE_URL` and `TEST_DATABASE_URL` point at it.
- Integration tests run migrations in `beforeAll` and `TRUNCATE TABLE users` in `beforeEach`. `TEST_DATABASE_URL` must never equal `DATABASE_URL`. The DB user must own the test database (the migrator creates the `drizzle` schema and the `pgcrypto` and `unaccent` extensions; both are trusted extensions on PostgreSQL 13+).

## Architecture

**Composition, no singletons.** `src/server.ts` is the only place with side effects (load config -> logger -> pg pool -> optional DB ping -> `createServer(createApp(...))` -> graceful shutdown). `createApp({ config, logger, pool })` in `src/app.ts` is a pure factory that never listens, so supertest drives it directly (see `tests/helpers/test-app.ts`, which also builds a test env with rate limits raised to 10000).

**Middleware order** is fixed in `createApp`: request-id -> request-logger -> security (helmet/cors/compression/global rate limit) -> `express.json` -> `/api/v1` router -> not-found -> error-handler.

**Wiring modules.** `src/routes/index.ts` is the composition root for features: it builds the token service, users repository and auth service from `config` and `pool`, then mounts each module router under `ROUTES.<X>.BASE`. A new module is registered there. Each module follows `routes -> controller -> service (-> repository)` with `create<Name>X(deps)` factories taking explicit dependencies. Request validation goes through `validate({ body, query, params })` middleware, and handlers read parsed input via `getValidated`.

**Response and error contract.** Success is `{ success: true, data, meta: { requestId } }` and errors are `{ success: false, error: { code, message, requestId, details? } }`, both built by helpers in `src/lib/http-response.ts` and typed in `src/types/api-response.types.ts`. Services throw `AppError` subclasses from `src/lib/errors/`, and the error-handler middleware normalizes everything else. In production, non-operational errors collapse to `INTERNAL_ERROR`. Express 5 forwards rejected async handlers automatically, so handlers just `throw`/`await`.

**Auth module** (`src/modules/auth/`): passwords hashed with scrypt (stored as `scrypt$...`), JWT access token only (no refresh), `authenticate` middleware verifies the Bearer token and re-checks the user still exists. Register and login each get their own rate-limiter instance so sign-ups do not consume the login budget. Login returns an identical 401 `INVALID_CREDENTIALS` for unknown email and wrong password, and the role is never read from the client (always `customer`). Emails are trimmed and lower-cased by the zod schema before storage.

**Products module** (`src/modules/products/`): `GET /products` (lang, page, limit<=100, category, brand, sport, gender, size, color, minPrice, maxPrice, `q`, sort) and `GET /products/:slug` (lang). Only `status = 'active'` is public; unknown/draft slug is 404 `PRODUCT_NOT_FOUND`. Prices are integer VND; a variant's `price` overrides `products.base_price`. `products.filters.ts` builds the WHERE clause (size/color/price share one `EXISTS` so they hit the same variant). List = 2 parallel queries (page + count), detail = 4, no N+1.

**Bilingual catalog (vi/en).** `?lang=vi|en` (zod enum, default `DEFAULT_LOCALE` = `vi`, constants `LOCALES`/`DEFAULT_LOCALE` in `catalog.constants.ts`) is exposed to the service as `locale`. Language-dependent text lives in `product_translations`, `category_translations`, `sport_translations` (PK `(<entity>_id, locale)`, `UNIQUE (locale, slug)`) and colors are `colors` (stable `code`, `hex`) + `color_translations`; `products`, `categories` and `sports` hold no name/slug/description, and variants point at `color_code`. Brands are not translated. `products.localization.ts` holds the aliased joins: each entity joins its default-locale translation (INNER, mandatory: a product/category without a `vi` row is not listed, and the count query joins them too so the total matches) and the requested-locale one (LEFT), read via `coalesce(selected, default)`, so a missing translation falls back to `vi` per row. `GET /products/:slug` matches the slug the list shows for that language (requested-locale slug, or the `vi` slug when the product has no translation in that language), so a slug of the other language is 404. `category`/`sport` filters take the slug of the requested language (or the `vi` slug when that category/sport has no translation in it), `color` takes the code or the requested-language label, and `q` searches only the requested language's translation row. `GET /catalog/filters` (`src/modules/catalog/`, same `?lang=`) returns the filter option lists (category tree, brands, sports, colors, sizes, genders, sorts, price range) limited to what public products use; its slugs and codes round-trip into `GET /products`.

**Full-text search.** `to_tsvector('simple', immutable_unaccent(name || ' ' || description))` over `product_translations`; that expression must stay textually identical to the GIN index `product_translations_search_idx` created in migration `0004_catalog_translations.sql` (an integration test asserts the planner uses it). `immutable_unaccent` and the `unaccent` extension come from `0003_catalog_fulltext_search.sql`. Migration 0004 was generated by drizzle-kit in two passes (additive, then drops) and merged by hand with the data move (existing rows become `vi` translations, free-text colors become stable codes) and the index; its data move was verified on legacy rows in a rolled-back transaction.

**Seed and fixtures.** Seed data is bilingual and split across `src/constants/catalog-seed-taxonomy.constants.ts` (colors, brands, sports, categories) and `catalog-seed-products.constants.ts` (both re-exported by `catalog-seed.constants.ts`); the seeders are in `src/db/seed/` (`catalog-taxonomy.seeder.ts`, `catalog.seeder.ts`; products are matched by their `vi` slug). Integration fixtures: `tests/helpers/catalog-fixtures.ts` (`truncateCatalog`, `insertCatalogFixtures`; SOCKS has no English translation and the BADMINTON sport / `blue` color have no English text, to exercise the fallback).

**Admin products** (`src/modules/admin-products/`, `/api/v1/admin/products`: list/detail/POST/PATCH/DELETE): every route runs `authenticate` then `authorizeRole(users, 'admin')` (`src/middlewares/authorize.middleware.ts`), which reads the caller's CURRENT role from the `users` row (the JWT role is only a snapshot), so SQL promotion/demotion applies immediately. Admins are created only with SQL (`UPDATE users SET role = 'admin'` or an INSERT with a hash from `npm run admin:hash`); register always creates `customer`. Writes run in one `db.transaction` (`admin-products.write.repository.ts`, with `.translations.ts`/`.collections.ts`/`.references.ts` helpers); unique violations map to 409 by constraint name (`UNIQUE_CONSTRAINTS`), unknown brand/category/sport/color/image sku to 422, shape errors and in-request duplicates to 400. PATCH merges scalars/translations but REPLACES `sports`/`variants`/`images` when present (variants matched by sku). DELETE is a soft delete (`status = 'archived'`), never a row delete. Category/sports are referenced by their Vietnamese slug.

**Admin attributes** (`src/modules/admin-catalog/`, mounted by `mountAdminCatalog` from `src/routes/index.ts`): CRUD for brands, categories, sports, colors under `/api/v1/admin/<entity>` plus `GET /api/v1/admin/catalog/options` (product-form drop-downs over ALL statuses; sizes are free text on variants, not an entity). Same `authenticate` + `authorizeRole` guard as admin products. Shared plumbing: `admin-catalog.service.ts` (`CatalogRepository` + generic CRUD service), `.controller.ts`/`.routes.ts` (generic, each entity supplies typed `CrudBindings` in `.entity-routes.ts`), `.translations.ts` (`TranslationStore` adapter per translations table: category/sport), `.transaction.ts` (`runCatalogWrite` maps unique violations to 409, `runCatalogDelete` maps a RESTRICT FK violation to `*_IN_USE`). Rules: categories have two levels (`admin-categories.rules.ts`, 422 `CATEGORY_PARENT_INVALID`); a color `code` is immutable (422 `COLOR_CODE_IMMUTABLE`, checked in the service); DELETE is a hard delete answering 204, or 409 `*_IN_USE` with usage counts. Usage counts use grouped queries (`admin-catalog.counts.ts`), NOT correlated sub-selects: Drizzle drops table names from a single-table query, so `where brand_id = id` inside a sub-select compared the wrong `id` and counted 0.

**Admin uploads** (`src/modules/admin-uploads/`, `POST /api/v1/admin/uploads/product-images`): two-step image flow. The admin uploads a file here, gets `{ url }`, then sends that url in `images[]` of `PATCH /admin/products/:id` (which REPLACES the whole gallery). Same `authenticate` + `authorizeRole` guard, and it runs BEFORE multer reads the body. Multipart (multer memory storage), single field `file`, JPEG/PNG/WebP up to 5 MiB; the real format is read from magic bytes (`image-signature.ts`) and must match the declared type. Stored name is a server-generated UUID in a constant folder, never the client filename. Storage sits behind `StorageService` (`storage.types.ts`), with the Cloudinary adapter in `cloudinary.storage.ts` and `storage.factory.ts` choosing it from `config.storage.cloudinary`. `createApp` accepts an optional `storage` so tests inject a fake and never hit Cloudinary. Errors: 400 `UPLOAD_FILE_REQUIRED`, 413 `UPLOAD_TOO_LARGE`, 415 `UPLOAD_INVALID_TYPE`, 503 `STORAGE_NOT_CONFIGURED`/`STORAGE_UPLOAD_FAILED`; multer errors are mapped to these `AppError`s in `admin-uploads.upload.ts`. Limits, MIME list and codes live in `src/constants/admin-uploads.constants.ts`. `POST /admin/uploads/product-images/batch` (field `files`, `parseImageBatchUpload`/`mapBatchUploadErrors`) uploads up to `BATCH_IMAGE_UPLOAD.MAX_FILES` (= `ADMIN_PRODUCT_LIMITS.MAX_IMAGES`, 50) images and answers 201 `{ urls }` in the order sent: the service validates ALL files first (nothing is stored if one is bad), uploads `BATCH_IMAGE_UPLOAD.CONCURRENCY` at a time through `settleWithConcurrency` (`src/lib/concurrency.ts`, stops starting new uploads after the first failure), and on a failure removes the already stored files via `StorageService.remove` (best effort, a failed removal is logged) before rethrowing the 503. The count is capped by multer's `files` limit so going over it is `400 UPLOAD_TOO_MANY_FILES` while a file under another field is `400 UPLOAD_FILE_REQUIRED`. Image reads are ordered by `position, id` everywhere (detail, admin detail and the list thumbnail), so ties are stable.

**Database.** Schemas in `src/db/schema/*.schema.ts` (re-exported from `index.ts`), SQL migrations in `src/db/migrations` (path constant `DB_PATHS.MIGRATIONS`, mirrored literally in `drizzle.config.ts`). Never hand-edit applied migrations: change the schema and run `db:generate`.

## Conventions enforced by lint/review

- No hardcoded string or number literals outside `src/constants/*` and `src/config/*`: routes, error codes, error/log messages, limits and defaults all live in `src/constants/`. Tests import these constants as well.
- No `any`. The `unknown` keyword is banned except in `src/config/env.ts` and `src/lib/errors/error-guards.ts`.
- Immutability: `readonly` fields, `as const`, `Object.freeze` for config and constants.
- Keep files small (200-400 lines, 800 max). Imports use the `.js` extension (ESM).
