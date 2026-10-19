// The anonymous data surface (CLAUDE.md rule 3, docs/02 "Who can reach the data"): with the anon key
// that ships in every page, a stranger reaches the public_* views and nothing else, and no response
// carries song.lyrics_chords. Runs against the local stack after `pnpm db:migrate && pnpm db:seed`.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { PRIVATE_LYRICS_MARKER } from "../../scripts/lib/seed-data";
import { loadLocalEnv } from "../../scripts/lib/load-env";

loadLocalEnv();
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const DATABASE_URL = process.env.DATABASE_URL!;

const PUBLIC_VIEWS = [
  "public_artist",
  "public_song",
  "public_performance",
  "public_queue",
  "public_reviews",
  "public_venue",
  "public_payout_methods",
  "public_vote_count",
  "public_availability",
];

// Column names that must never reach an anonymous reader.
const PRIVATE_COLUMN = /lyrics|contact|comment|device_hash|email|token|claimed_by|account_id|disabled/i;

const anon = { apikey: ANON_KEY, authorization: `Bearer ${ANON_KEY}` };

let sql: postgres.Sql;
let baseTables: string[];

test.beforeAll(async () => {
  expect(SUPABASE_URL, "run pnpm env:local first").toBeTruthy();
  sql = postgres(DATABASE_URL, { max: 1, onnotice: () => {} });
  const rows = await sql<{ table_name: string }[]>`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`;
  baseTables = rows.map((r) => r.table_name);
});

test.afterAll(async () => {
  await sql?.end();
});

test("every base table has RLS on and no policy", async () => {
  expect(baseTables.length).toBeGreaterThanOrEqual(20);
  const withoutRls = await sql`
    select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`;
  expect(withoutRls.map((r) => r.relname)).toEqual([]);
  const policies = await sql`select tablename, policyname from pg_policies where schemaname = 'public'`;
  expect(policies).toEqual([]);
});

// pg_graphql (on in hosted projects, off in the local stack) answers by these same grants.
test("the API roles hold privileges only on the public views, and only select", async () => {
  const grants = await sql<{ grantee: string; table_name: string; privilege_type: string }[]>`
    select grantee, table_name, privilege_type from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated')`;
  for (const grant of grants) {
    expect(PUBLIC_VIEWS, `${grant.grantee} has ${grant.privilege_type} on ${grant.table_name}`).toContain(grant.table_name);
    expect(grant.privilege_type).toBe("SELECT");
  }
  for (const view of PUBLIC_VIEWS) {
    expect(grants.some((g) => g.grantee === "anon" && g.table_name === view)).toBe(true);
  }
});

test("the seeded artist's rates are not public: they are shown to bars only on request", async ({ request }) => {
  const [seeded] = await sql<{ visible: boolean }[]>`select visible_to_venues as visible from artist where slug = 'tsimaphei'`;
  test.skip(seeded?.visible !== false, "the local artist was set to show rates to bars");
  const response = await request.get(`${SUPABASE_URL}/rest/v1/public_artist?slug=eq.tsimaphei&select=rates`, { headers: anon });
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual([{ rates: null }]);
});

test("the anon key reads no row from any base table", async ({ request }) => {
  // The seed put rows in these, so an empty answer means "refused", not "nothing there".
  const [counted] = await sql<{ songs: number }[]>`select count(*)::int as songs from song`;
  expect(counted?.songs).toBeGreaterThan(0);

  for (const table of baseTables) {
    const response = await request.get(`${SUPABASE_URL}/rest/v1/${table}?select=*&limit=5`, { headers: anon });
    const body = await response.text();
    const rows = response.ok() ? (JSON.parse(body) as unknown[]) : [];
    expect(rows, `${table} answered ${response.status()} with rows`).toEqual([]);
    expect(body).not.toContain(PRIVATE_LYRICS_MARKER);
  }
});

test("the anon key cannot write to any base table", async ({ request }) => {
  for (const table of baseTables) {
    const response = await request.post(`${SUPABASE_URL}/rest/v1/${table}`, {
      headers: { ...anon, "content-type": "application/json", prefer: "return=minimal" },
      data: {},
    });
    // Refused for lack of privilege, not for a missing column value.
    expect([401, 403], `${table} answered ${response.status()}`).toContain(response.status());
    expect(((await response.json()) as { code?: string }).code, table).toBe("42501");
  }
});

test("the public views answer, and carry no private column or lyrics", async ({ request }) => {
  const columns = await sql<{ table_name: string; column_name: string }[]>`
    select table_name, column_name from information_schema.columns
    where table_schema = 'public' and table_name like 'public\\_%'`;
  expect(new Set(columns.map((c) => c.table_name))).toEqual(new Set(PUBLIC_VIEWS));
  for (const { table_name, column_name } of columns) expect(column_name, `${table_name}.${column_name}`).not.toMatch(PRIVATE_COLUMN);

  for (const view of PUBLIC_VIEWS) {
    const response = await request.get(`${SUPABASE_URL}/rest/v1/${view}?select=*`, { headers: anon });
    expect(response.status(), view).toBe(200);
    expect(await response.text(), view).not.toContain(PRIVATE_LYRICS_MARKER);
  }
  const songs = await request.get(`${SUPABASE_URL}/rest/v1/public_song?select=id`, { headers: anon });
  expect(((await songs.json()) as unknown[]).length).toBe(30);
});

test("the column cannot be asked for by name through a view", async ({ request }) => {
  const response = await request.get(`${SUPABASE_URL}/rest/v1/public_song?select=lyrics_chords`, { headers: anon });
  expect(response.ok()).toBe(false);
  expect(await response.text()).not.toContain(PRIVATE_LYRICS_MARKER);
});

