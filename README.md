# FashionShop API

Production-grade REST API foundation built with **Node.js 22**, **Express 5**, **TypeScript (strict, ESM)** and **PostgreSQL** (node-postgres + Drizzle ORM).

This repository contains only the platform layer — configuration, database access, error handling, logging, security middleware, health checks and tests. Business modules (products, orders, users, ...) are added on top following the conventions below.

## Prerequisites

| Tool           | Version                         |
| -------------- | ------------------------------- |
| Node.js        | 22.x (see `.nvmrc`)             |
| npm            | 10+                             |
| Docker Desktop | Any recent version (Compose v2) |

## Getting started

```bash
# 1. Install dependencies
npm install

# 2. Create your local environment file
cp .env.example .env

# 3. Start PostgreSQL (main + test databases)
docker compose up -d

# 4. Apply database migrations
npm run db:migrate

# 5. Start the API in watch mode
npm run dev
```

Verify it is running:

```bash
curl http://localhost:3000/api/v1/health/live
curl http://localhost:3000/api/v1/health/ready
```

## Scripts

| Script                     | Description                                                            |
| -------------------------- | ---------------------------------------------------------------------- |
| `npm run dev`              | Start the server with `tsx watch` (auto-reload)                        |
| `npm run build`            | Compile TypeScript to `dist/` (`tsconfig.build.json`)                  |
| `npm start`                | Run the compiled server from `dist/server.js`                          |
| `npm run lint`             | ESLint (typescript-eslint `strict-type-checked`)                       |
| `npm run lint:fix`         | ESLint with auto-fix                                                   |
| `npm run format`           | Format all files with Prettier                                         |
| `npm run format:check`     | Check formatting without writing                                       |
| `npm run typecheck`        | Type-check sources and tests without emitting                          |
| `npm test`                 | Run all tests (unit + integration)                                     |
| `npm run test:unit`        | Unit tests only (no database required)                                 |
| `npm run test:integration` | Integration tests against the `postgres-test` service                  |
| `npm run test:coverage`    | All tests with V8 coverage (80% gate on lines/branches/funcs/stmts)    |
| `npm run db:generate`      | Generate a SQL migration from `src/db/schema` changes                  |
| `npm run db:migrate`       | Apply pending migrations from `src/db/migrations`                      |
| `npm run db:seed`          | Load ~20 bilingual (vi + en) sample products (idempotent, not in prod) |
| `npm run db:studio`        | Open Drizzle Studio                                                    |
| `npm run admin:hash`       | Print the scrypt hash of a password for the admin `INSERT` (see below) |

## Environment variables

All variables are validated at startup by `src/config/env.schema.ts`. Invalid configuration aborts the process with a readable error.

| Variable                    | Default       | Description                                                              |
| --------------------------- | ------------- | ------------------------------------------------------------------------ |
| `NODE_ENV`                  | `development` | `development` \| `test` \| `production`                                  |
| `PORT`                      | `3000`        | HTTP port                                                                |
| `HOST`                      | `0.0.0.0`     | Bind address                                                             |
| `TRUST_PROXY`               | `false`       | Express `trust proxy`: `true`/`false`, hop count, or subnet list         |
| `SHUTDOWN_TIMEOUT_MS`       | `10000`       | Force-exit if graceful shutdown takes longer                             |
| `LOG_LEVEL`                 | `info`        | `fatal` \| `error` \| `warn` \| `info` \| `debug` \| `trace` \| `silent` |
| `CORS_ORIGINS`              | _(empty)_     | Comma-separated allowed origins; empty disables CORS; `*` allows any     |
| `RATE_LIMIT_WINDOW_MS`      | `900000`      | Rate-limit window                                                        |
| `RATE_LIMIT_MAX`            | `100`         | Max requests per IP per window                                           |
| `DATABASE_URL`              | — (required)  | `postgres://user:pass@host:port/db`                                      |
| `DB_POOL_MAX`               | `10`          | Max pool clients                                                         |
| `DB_POOL_IDLE_TIMEOUT_MS`   | `30000`       | Idle client timeout                                                      |
| `DB_CONNECTION_TIMEOUT_MS`  | `5000`        | Connection acquisition timeout                                           |
| `DB_HEALTHCHECK_TIMEOUT_MS` | `2000`        | Timeout for the readiness `SELECT 1`                                     |
| `DB_SSL`                    | `false`       | Use TLS for database connections                                         |
| `DB_VERIFY_ON_BOOT`         | `true`        | Ping the database at boot and exit if unreachable                        |
| `CLOUDINARY_CLOUD_NAME`     | _(unset)_     | Cloudinary cloud name (product image upload)                             |
| `CLOUDINARY_API_KEY`        | _(unset)_     | Cloudinary API key                                                       |
| `CLOUDINARY_API_SECRET`     | _(unset)_     | Cloudinary API secret (never commit it)                                  |

The three `CLOUDINARY_*` variables are optional but all-or-nothing: setting only some of them aborts the boot. Without them the server runs normally and `POST /api/v1/admin/uploads/product-images` answers `503 STORAGE_NOT_CONFIGURED`. Create a free account at cloudinary.com and copy the three values from the dashboard (Settings > API Keys).

Docker Compose variables: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` (main DB, default port 5432) and `POSTGRES_TEST_USER`, `POSTGRES_TEST_PASSWORD`, `POSTGRES_TEST_DB`, `POSTGRES_TEST_PORT` (test DB, default port 5433). Integration tests connect via `TEST_DATABASE_URL` (defaults to the `postgres-test` service).

## API conventions

- All routes live under `/api/v1` (`API_PREFIX` in `src/constants/routes.constants.ts`).
- Every response carries an `x-request-id` header (an incoming valid id is reused).
- Success envelope:

  ```json
  { "success": true, "data": { "status": "ok", "uptime": 12.3 }, "meta": { "requestId": "..." } }
  ```

- Error envelope:

  ```json
  {
    "success": false,
    "error": { "code": "VALIDATION_ERROR", "message": "...", "requestId": "...", "details": [] }
  }
  ```

  In production, unexpected (non-operational) errors are reduced to `INTERNAL_ERROR` and stack traces are never returned.

### Health endpoints

| Method | Path                   | Result                                                          |
| ------ | ---------------------- | --------------------------------------------------------------- |
| GET    | `/api/v1/health/live`  | `200` — process is up (`status`, `uptime`)                      |
| GET    | `/api/v1/health/ready` | `200` when the DB answers `SELECT 1`, else `503 DB_UNAVAILABLE` |

### Product catalog endpoints (public, read-only)

Run `npm run db:migrate` then `npm run db:seed` for sample data. Prices are whole VND. Only `active` products are visible.

| Method | Path                      | Result                                                                        |
| ------ | ------------------------- | ----------------------------------------------------------------------------- |
| GET    | `/api/v1/products`        | `200` `{ items, pagination: { page, limit, total, totalPages } }`             |
| GET    | `/api/v1/products/:slug`  | `200` `{ product }` with variants, images and sports; `404 PRODUCT_NOT_FOUND` |
| GET    | `/api/v1/catalog/filters` | `200` option lists for the filter UI (see below)                              |

`GET /catalog/filters?lang=vi|en` returns `{ categories (2-level tree with children), brands, sports, colors ({ code, label, hex }), sizes, genders, sorts, price: { min, max } }`. Only options used by at least one public (active) product are listed, so selecting one never gives an empty product list; `price` is `{ min: null, max: null }` when nothing is for sale. Slugs, codes and sizes are exactly what `GET /products` accepts for `category`, `sport`, `brand`, `color` and `size`.

`GET /products` query parameters (all optional): `lang` (`vi` default, or `en`), `page` (default 1), `limit` (default 20, max 100), `category` (slug, includes sub-categories), `brand`, `sport`, `gender` (`men|women|unisex|kids`), `size`, `color`, `minPrice`, `maxPrice`, `q` (accent-insensitive full-text search over name and description, e.g. `giay chay bo`), `sort` (`newest` default, `price_asc`, `price_desc`). `size`, `color` and the price bounds are matched against the same variant. Importing `postman/FashionShop_User_API.postman_collection.json` gives ready-made requests.

#### Languages (`?lang=vi|en`)

Both endpoints take `?lang=vi|en` (default `vi`; anything else is `400 VALIDATION_ERROR`). Product, category and sport names/slugs, product descriptions and color labels live in translation tables, so the same product has a different name and slug per language (`giay-chay-bo-aeroflex-pulse-2` in Vietnamese, `aeroflex-pulse-2-running-shoes` in English). Brands are not translated.

- A slug only resolves in its own language: `GET /products/aeroflex-pulse-2-running-shoes?lang=en` works, the same slug with `lang=vi` is `404`. `category`, `sport` and `color` filters use the slugs/labels of the requested language; a color is also matched by its stable code (`black`). A category or sport without a translation in the requested language is matched by its Vietnamese slug, the one the filter menu shows for it.
- `q` searches only the requested language's text (`lang=en&q=running shoes`; Vietnamese text finds nothing with `lang=en`, and the reverse).
- A product, category, sport or color without a translation in the requested language falls back to the Vietnamese text (per translation row, not per field). Such a product is listed, and addressed, by its Vietnamese slug, but it is not found by `q` in the other language.
- Variants return `color` (localized label), `colorCode` (stable, e.g. `black`) and `colorHex`. An image without stored alt text uses the localized product name as `alt`.
- Every product, category and sport must have a Vietnamese translation; one without it is not listed.

The migration `0003_catalog_fulltext_search.sql` runs `CREATE EXTENSION unaccent` (a trusted extension on PostgreSQL 13+, so the database owner can create it; older versions or restricted hosts need a superuser to run it once). Migration `0004_catalog_translations.sql` moves the existing name/slug/description (and free-text colors) into Vietnamese translations before dropping the old columns, and moves the full-text index to `product_translations`.

### Admin product management (admin only)

`/api/v1/admin/products` creates, reads, updates and archives products. Every route requires `Authorization: Bearer <token>` of a user whose **current database role** is `admin` (`401` without a valid token, `403` for any other role). The role is read from the `users` row on every request, not from the token, so promoting or demoting a user with SQL takes effect immediately, without logging in again. The API can never create an admin: `POST /auth/register` always creates a `customer`.

#### Creating the first admin (SQL only)

Option 1: register normally through the API (`POST /api/v1/auth/register`), then promote the account:

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
```

Option 2: insert the row yourself. Get the password hash first (it never leaves your machine):

```bash
npm run admin:hash -- 'a-strong-password'      # or: echo 'a-strong-password' | npm run admin:hash
```

```sql
INSERT INTO users (email, password_hash, full_name, role)
VALUES ('admin@example.com', 'scrypt$32768$8$1$<salt>$<hash>', 'Shop Admin', 'admin');
```

Use a lower-case email. Passing the password as an argument can end up in your shell history; piping it (second form) does not. Revoke with `UPDATE users SET role = 'customer' WHERE email = '...';`. Log in as usual (`POST /auth/login`) and send the returned `accessToken`.

#### Endpoints

| Method | Path                         | Result                                                                                                                                                                    |
| ------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/admin/products`     | `200` `{ items, pagination }`, all statuses. Filters: `status`, `q`, `brand`, `category`, `lang`, `page`, `limit`, `sort` (`newest` default, `oldest`, `updated`, `name`) |
| GET    | `/api/v1/admin/products/:id` | `200` `{ product }` raw editing view: both translations, every variant (raw `price`), images, sports; `404 PRODUCT_NOT_FOUND`                                             |
| POST   | `/api/v1/admin/products`     | `201` `{ product }`                                                                                                                                                       |
| PATCH  | `/api/v1/admin/products/:id` | `200` `{ product }`                                                                                                                                                       |
| DELETE | `/api/v1/admin/products/:id` | `200` `{ product }` with `status: "archived"`                                                                                                                             |

`POST` body (`brand` and `category` are slugs, `sports` are Vietnamese slugs, `color` is a color code such as `black`; the Vietnamese translation is required, English is optional; an omitted `slug` is derived from the name, accents removed, with `-2`, `-3` ... added when taken):

```json
{
  "gender": "men",
  "status": "draft",
  "basePrice": 2000000,
  "brand": "aeroflex",
  "category": "giay-chay-bo",
  "translations": {
    "vi": { "name": "Giày chạy bộ Aero 9", "description": "Nhẹ và êm" },
    "en": { "name": "Aero 9 Running Shoes", "description": "Light and cushioned" }
  },
  "sports": ["chay-bo"],
  "variants": [
    { "sku": "AERO-9-42-BLK", "size": "42", "color": "black", "price": null, "stockQuantity": 5 }
  ],
  "images": [
    { "url": "products/aero-9/1.jpg", "alt": "Front", "position": 0, "variantSku": "AERO-9-42-BLK" }
  ]
}
```

- `status` defaults to `draft`; only `active` products appear in the public API. `price` is a per-variant override in whole VND (`null` or absent uses `basePrice`). `position` defaults to the index in the array (lowest = primary image). An image `url` is an `http(s)` URL or a relative path (`products/x/1.jpg`); other schemes are rejected. The server owns `id`, `createdAt` and `updatedAt`: sending them is a `400`.
- `PATCH` accepts any subset of the fields. Scalars and translations are **merged** (editing a name keeps the existing slug, so URLs stay stable; send `slug` to change it; a language that does not exist yet needs a `name`; `"en": null` removes English, Vietnamese cannot be removed). `sports`, `variants` and `images`, when present, **replace** the whole collection: variants are matched by `sku` (a known sku is updated in place and keeps its id, a new sku is created, a missing sku is deleted), images are rewritten (their ids change). Everything runs in one transaction: a failure leaves the product untouched.
- `DELETE` is a **soft delete**: it sets `status = 'archived'` and returns the product. It is idempotent. Rows are never deleted, because orders will reference products. Archived products disappear from the public API but stay visible to admins.

| Status | When                                                                                                                                                       |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | Body or query shape is invalid, including duplicate `sku`/size+color/sport inside the request (`VALIDATION_ERROR`)                                         |
| `401`  | Missing, invalid or expired token, or the account no longer exists                                                                                         |
| `403`  | Valid token, but the current role is not `admin` (`FORBIDDEN`)                                                                                             |
| `404`  | Unknown product id (`PRODUCT_NOT_FOUND`)                                                                                                                   |
| `409`  | Taken slug (`PRODUCT_SLUG_TAKEN`), sku (`SKU_ALREADY_EXISTS`) or size+color (`VARIANT_COMBINATION_TAKEN`)                                                  |
| `422`  | Unknown brand, category, sport, color or image `variantSku`, or a new translation without a `name` (`UNPROCESSABLE_ENTITY`, `details` lists every problem) |

### Product image upload (admin only)

Uploading is separate from editing a product: first upload the file, then send the returned `url` in `images[].url` of `POST` or `PATCH /api/v1/admin/products`.

`POST /api/v1/admin/uploads/product-images` takes `multipart/form-data` with ONE file in the field `file` (same admin authentication as products; the guard runs before the body is read).

```bash
curl -X POST http://localhost:3000/api/v1/admin/uploads/product-images \
  -H "Authorization: Bearer <accessToken>" \
  -F "file=@./photo.jpg;type=image/jpeg"
# 201 { "success": true, "data": { "url": "https://res.cloudinary.com/<cloud>/image/upload/v.../fashionshop/products/<uuid>.jpg" }, "meta": { ... } }

curl -X PATCH http://localhost:3000/api/v1/admin/products/<productId> \
  -H "Authorization: Bearer <accessToken>" -H "Content-Type: application/json" \
  -d '{ "images": [{ "url": "<url from the upload>", "alt": "Front", "position": 0 }] }'
```

- Accepted: JPEG, PNG and WebP up to 5 MiB. The format is read from the file's magic bytes, not trusted from the `Content-Type`, and must match the declared type. The stored name is a server-generated UUID in the `fashionshop/products` folder; the client file name is never used.
- Remember that `PATCH` **replaces** the whole `images` list: send the existing images again (from `GET /admin/products/:id`) together with the new one.

#### Several images at once

`POST /api/v1/admin/uploads/product-images/batch` takes `multipart/form-data` with the files in the field `files` (repeat the field once per file). At most 50 files per request, the size of one product gallery (`ADMIN_PRODUCT_LIMITS.MAX_IMAGES`); every file follows the same rules as above.

```bash
curl -X POST http://localhost:3000/api/v1/admin/uploads/product-images/batch \
  -H "Authorization: Bearer <accessToken>" \
  -F "files=@./front.jpg;type=image/jpeg" -F "files=@./back.png;type=image/png"
# 201 { "success": true, "data": { "urls": ["https://res.cloudinary.com/.../<uuid>.jpg", "https://res.cloudinary.com/.../<uuid>.png"] }, "meta": { ... } }
```

- `urls` keeps the order of the files you sent. Pass them as `images[]` of `PATCH /api/v1/admin/products/:id` with `position` 0, 1, 2, ... (lowest position is the primary image).
- Every file is validated BEFORE any is stored, so one bad file stores nothing. Uploads to Cloudinary run a few at a time. Cloudinary has no all-or-nothing upload: if one upload fails, the files already stored by that request are deleted (best effort, a failed delete is logged) and the answer is `503`.
- Memory: files are buffered in memory while they are validated, so a full batch can hold up to 50 x 5 MiB at once.
- Extra errors: more than 50 files is `400 UPLOAD_TOO_MANY_FILES`; a file in a field other than `files` is `400 UPLOAD_FILE_REQUIRED`.

#### Errors

| Status | When                                                                                                     |
| ------ | -------------------------------------------------------------------------------------------------------- |
| `400`  | No file, an empty file, a wrong field name or more than one file (`UPLOAD_FILE_REQUIRED`)                |
| `401`  | Missing, invalid or expired token                                                                        |
| `403`  | Valid token, but the current role is not `admin`                                                         |
| `413`  | File larger than 5 MiB (`UPLOAD_TOO_LARGE`)                                                              |
| `415`  | Not JPEG/PNG/WebP, or the content does not match the declared type (`UPLOAD_INVALID_TYPE`)               |
| `503`  | Cloudinary is not configured (`STORAGE_NOT_CONFIGURED`) or rejected the upload (`STORAGE_UPLOAD_FAILED`) |

### Admin catalog attributes (admin only)

Brands, categories, sports and colors are managed with the same admin authentication as products. Sizes are free text on variants (edit them through `PATCH /api/v1/admin/products/:id`).

| Path (all `GET` list, `POST`, and `GET`/`PATCH`/`DELETE` on the item) | Item key         | Notes                                                                                                                                   |
| --------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/v1/admin/brands[/:id]`                                          | uuid             | `name`, optional `slug` (derived from the name)                                                                                         |
| `/api/v1/admin/categories[/:id]`                                      | uuid             | `translations` (`vi` required, `en` optional), `parentId`, `sortOrder`. Two levels only; `422 CATEGORY_PARENT_INVALID` for a bad parent |
| `/api/v1/admin/sports[/:id]`                                          | uuid             | `translations` (`vi` required, `en` optional)                                                                                           |
| `/api/v1/admin/colors[/:code]`                                        | the color `code` | `code` (never changes: `422 COLOR_CODE_IMMUTABLE`), `hex` (`#RRGGBB`), `labels` (`vi` required, `en` optional)                          |
| `GET /api/v1/admin/catalog/options`                                   | -                | Drop-down data for the product form: brands, category tree, sports, colors, sizes in use, genders, statuses, sorts (any product status) |

- Lists are not paginated and carry usage counts (`productCount`, `childCount`, `variantCount`). `POST` answers `201`, `PATCH` `200`, both with the entity under `data.<brand|category|sport|color>`.
- `PATCH` merges per field and per language (`"en": null` removes a translation; adding a language needs a `name`). Changing a slug changes the public URL; renaming keeps it.
- `DELETE` is a **hard delete** that answers `204` with no body, and only when nothing refers to the row; otherwise `409` `BRAND_IN_USE` / `CATEGORY_IN_USE` (has products or sub-categories) / `SPORT_IN_USE` / `COLOR_IN_USE`, with `details` giving the counts. Taken slugs/codes answer `409` `*_SLUG_TAKEN` / `COLOR_CODE_TAKEN`.

## Folder conventions

```
src/
  server.ts          Entrypoint: config -> logger -> pool -> DB check -> listen; graceful shutdown
  app.ts             createApp({ config, logger, pool }) factory (no listen) for testability
  config/            Env schema (zod) and frozen, typed AppConfig
  constants/         ALL literals: HTTP status, error codes/messages, routes, app defaults
  db/                Pool/drizzle factories, health ping, schema barrel, migrations, migrator
  lib/               Logger, error classes + normalization, shutdown, response helpers
  middlewares/       request-id, request-logger, security, validate, not-found, error-handler
  modules/<name>/    Feature modules: <name>.routes.ts / .controller.ts / .service.ts
  routes/index.ts    Mounts every module router under API_PREFIX
  types/             Express augmentation and API envelope types
tests/
  unit/              Fast tests, no database
  integration/       Real PostgreSQL (docker compose `postgres-test`)
  helpers/           Test app factory and stubs
```

Rules enforced by convention and lint:

- **No hardcoded literals** outside `src/constants/*` and `src/config/*`.
- **No `any`**, and the `unknown` keyword is banned everywhere except `src/config/env.ts` and `src/lib/errors/error-guards.ts`, where external input is narrowed immediately.
- **Immutability**: `readonly` fields, `as const`, frozen config and envelopes.
- **Factories over singletons**: modules receive dependencies (pool, logger, config) as arguments; no module-level side effects.
- Files stay small (200–400 lines, 800 max).

## Adding a new module

1. **Schema** — create `src/db/schema/<name>.schema.ts` with Drizzle table definitions and re-export it from `src/db/schema/index.ts`.
2. **Migration** — run `npm run db:generate`, review the SQL in `src/db/migrations`, then `npm run db:migrate`. Commit the generated files.
3. **Constants** — add route paths to `ROUTES` in `routes.constants.ts` and any new error codes/messages to the constants files.
4. **Module files** in `src/modules/<name>/`:
   - `<name>.service.ts` — `create<Name>Service(deps)` with business logic; throws `AppError` subclasses (`NotFoundError`, `ConflictError`, ...).
   - `<name>.controller.ts` — thin request handlers that call the service and respond with `buildSuccessEnvelope(...)`.
   - `<name>.schemas.ts` — zod schemas for `body` / `query` / `params`.
   - `<name>.routes.ts` — `create<Name>Router(deps)` using `validate(schemas)` and reading parsed input with `getValidated(res, schemas)`.
5. **Mount** the router in `src/routes/index.ts`.
6. **Tests** — unit tests for the service in `tests/unit/modules/<name>/`, HTTP tests in `tests/integration/`.

Express 5 forwards rejected promises from async handlers to the error handler automatically — just `throw` or `await`.

## Testing

```bash
npm run test:unit                       # no database needed
docker compose up -d postgres-test      # start the test database (tmpfs, port 5433)
npm run test:integration
npm run test:coverage                   # requires postgres-test as well
```

## Graceful shutdown

On `SIGINT` / `SIGTERM` the server stops accepting connections, waits for in-flight requests, drains the pg pool and exits. If cleanup exceeds `SHUTDOWN_TIMEOUT_MS` the process force-exits with code 1. `unhandledRejection` and `uncaughtException` are logged at `fatal` level and trigger the same shutdown with a failure exit code.
