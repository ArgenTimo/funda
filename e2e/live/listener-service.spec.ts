// The listener's writes and the exchange rates, run on the services against the local database
// (docs/05 virtual case, docs/08 FX): who receives a tip, what it was worth then, a message without
// money, the limits on amounts, and rates that never block a page.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { createDb } from "../../db/client";
import type { PublicActionError } from "../../lib/public-action";
import { getRates, resetRateRefresh, storeRates, type FetchedRate } from "../../server/services/fx";
import { artistTipInput, createTip } from "../../server/services/listener";
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { setUpLiveArtist, startLiveShow } from "../helpers/live-show";

let sql: postgres.Sql;
let handle: ReturnType<typeof createDb>;
let artist: TestArtist;

const DEVICE = "a".repeat(64);
// Uruguayan pesos: a currency no other test file pins, so parallel files do not see this rate.
const UYU: FetchedRate = { currency: "UYU", rateType: "market", rate: "40.00000000", source: "e2e" };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  handle = createDb(env.databaseUrl, { max: 2 });
  artist = await createTestArtist(sql, "listener");
  await setUpLiveArtist(sql, artist, { titles: ["One"], lyrics: () => "x", payout: { value: "ana.guitarra", holder: "Ana", currency: "UYU" } });
  // A known rate, newer than anything else in the table.
  await storeRates(handle.db, [UYU], new Date(Date.now() + 60_000));
});

test.afterAll(async () => {
  // Even after a failure: a rate dated in the future would make every stored rate look fresh.
  if (sql) await sql`delete from fx_rate where source in ('e2e', 'e2e-refresh')`;
  resetRateRefresh();
  if (artist) await deleteTestArtist(sql, artist);
  await handle?.close();
  await sql?.end();
});

const refusal = (promise: Promise<unknown>) => promise.then(() => null, (e: PublicActionError) => e.key);

test("a tip without a show goes to the artist, worth its amount then in USD and in the account's currency", async () => {
  // Through the route's own schema, which trims what was typed.
  await createTip(handle.db, artistTipInput.parse({ artistSlug: artist.slug, amount: 300, currency: "USD", comment: "  great  ", contact: "@ana" }), DEVICE, new Date());
  const [row] = await sql`select * from tip where artist_id = ${artist.artistId}`;
  expect(row).toMatchObject({ receiver_kind: "artist", performance_id: null, amount: "300", currency: "USD", amount_usd: "300", amount_local: "12000", local_currency: "UYU", comment: "great", contact: "@ana", status: "claimed", device_hash: DEVICE });
  expect(row!.fx_fetched_at).not.toBeNull();
});

test("a message without money needs words; absurd amounts and unknown artists are refused", async () => {
  expect(await refusal(createTip(handle.db, { artistSlug: artist.slug, amount: 0, currency: "USD" }, DEVICE, new Date()))).toBe("empty_message");
  await createTip(handle.db, { artistSlug: artist.slug, amount: 0, currency: "USD", comment: "lindo show" }, DEVICE, new Date());
  expect(await refusal(createTip(handle.db, { artistSlug: artist.slug, amount: 500_000, currency: "USD" }, DEVICE, new Date()))).toBe("too_much");
  expect(await refusal(createTip(handle.db, { artistSlug: "nobody-here", amount: 100, currency: "USD" }, DEVICE, new Date()))).toBe("not_found");
  const messages = await sql`select amount, comment from tip where artist_id = ${artist.artistId} and amount = 0`;
  expect(messages).toEqual([{ amount: "0", comment: "lindo show" }]);
});

test("through the venue, the tip goes to the venue for the artist", async () => {
  const [venue] = await sql`select id from venue order by name limit 1`;
  await sql`insert into payout_method (owner_kind, owner_id, type, label, value, currency) values ('venue', ${venue!.id}, 'alias_cvu', '', 'bar.salta', 'UYU')`;
  const [show] = await sql`insert into performance (artist_id, venue_id, starts_at, status) values (${artist.artistId}, ${venue!.id}, now(), 'scheduled') returning id`;
  const live = await startLiveShow(artist);
  try {
    await sql`update performance set status = 'cancelled' where id = ${show!.id}`;
    await sql`update performance set venue_id = ${venue!.id}, payout_mode = 'via_venue', payout_venue_id = ${venue!.id} where id = ${live.showId}`;
    await createTip(handle.db, { artistSlug: artist.slug, amount: 100, currency: "USD" }, DEVICE, new Date());
    const [row] = await sql`select receiver_kind, venue_id, performance_id from tip where artist_id = ${artist.artistId} order by created_at desc limit 1`;
    expect(row).toEqual({ receiver_kind: "venue_for_artist", venue_id: venue!.id, performance_id: live.showId });
  } finally {
    await live.end();
    await live.close();
    await sql`delete from tip where venue_id = ${venue!.id}`;
    await sql`delete from payout_method where owner_kind = 'venue' and value = 'bar.salta'`;
  }
});

test("rates: fresh ones are used as they are; stale ones are served while a refresh runs behind", async () => {
  const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  resetRateRefresh();
  let calls = 0;
  let release!: () => void;
  const fetcher = () => {
    calls += 1;
    return new Promise<FetchedRate[]>((resolve) => {
      release = () => resolve([{ ...UYU, rate: "41.00000000", source: "e2e-refresh" }]);
    });
  };
  // Three days later the stored rate is stale: the answer comes at once, with the old rate.
  const stale = await getRates(handle.db, later, fetcher);
  expect(stale.rates.UYU).toBe(4_000_000_000n);
  expect(calls).toBe(1);
  // A second page meanwhile does not start another fetch.
  await getRates(handle.db, later, fetcher);
  expect(calls).toBe(1);
  release();
  await expect.poll(async () => (await getRates(handle.db, later, fetcher)).rates.UYU).toBe(4_100_000_000n);
});
