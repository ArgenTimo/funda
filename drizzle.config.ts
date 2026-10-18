import { defineConfig } from "drizzle-kit";

import { loadLocalEnv } from "./scripts/lib/load-env";

loadLocalEnv();

const url = process.env.DATABASE_URL;
if (!url && !process.argv.includes("generate")) {
  throw new Error("DATABASE_URL is not set. Run `pnpm exec supabase start` and `pnpm env:local` first.");
}

export default defineConfig({
  schema: "./db/schema/index.ts",
  out: "./db/migrations",
  dialect: "postgresql",
  // Supabase owns auth, storage and realtime; Funda's tables live in public.
  schemaFilter: ["public"],
  dbCredentials: { url: url ?? "" },
  migrations: { schema: "drizzle", table: "__drizzle_migrations" },
  strict: true,
  verbose: true,
});
