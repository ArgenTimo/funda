// `pnpm db:seed` — idempotent seed of the local database. The data itself (the owner artist,
// 30 placeholder songs, three fictional venues in Salta) arrives with the schema in build step 2.
import postgres from "postgres";

import { loadLocalEnv, requireEnv } from "./lib/load-env";

loadLocalEnv();
const url = requireEnv("DATABASE_URL", "Run `pnpm exec supabase start` and `pnpm env:local` first.");

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql`select 1`;
  console.log("db:seed: database reachable; nothing to seed yet (the schema arrives in build step 2).");
} finally {
  await sql.end();
}
