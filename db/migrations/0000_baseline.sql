-- Baseline: gives drizzle-kit a migration history before the schema exists, so `pnpm db:migrate`
-- works from build step 1. Tables, views and policies arrive in build step 2.
COMMENT ON SCHEMA public IS 'Funda application schema, see docs/03-data-model.md';
