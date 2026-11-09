-- Baseline migration: enable extensions shared by future tables.
-- pgcrypto provides gen_random_uuid() and cryptographic helpers.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
