import { createDb, type Db } from "@/db/client";

// One pool per server process; Next's dev server reloads modules, so keep it on globalThis.
const holder = globalThis as unknown as { fundaDb?: Db };

export function getDb(): Db {
  if (!holder.fundaDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    holder.fundaDb = createDb(url).db;
  }
  return holder.fundaDb;
}
