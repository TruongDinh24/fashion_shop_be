-- Accent-insensitive full-text search over products (name + description).
-- Hand-written: drizzle-kit cannot express expression/GIN indexes that call functions.
-- `unaccent` is a contrib extension (creating it needs a superuser or a trusted extension).
CREATE EXTENSION IF NOT EXISTS "unaccent";--> statement-breakpoint
-- unaccent() is only STABLE, so it cannot be used in an index expression directly.
-- This wrapper pins the dictionary, which makes it safe to declare IMMUTABLE.
CREATE OR REPLACE FUNCTION immutable_unaccent(input text) RETURNS text
	LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
	AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, input) $$;--> statement-breakpoint
-- The 'simple' configuration does no stemming (suits Vietnamese). Queries must use this exact expression.
CREATE INDEX "products_search_idx" ON "products" USING gin (
	to_tsvector('simple'::regconfig, immutable_unaccent("name" || ' ' || "description"))
);
