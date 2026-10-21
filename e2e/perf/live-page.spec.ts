// The mobile budget (mobile-first-public-pages skill, docs/07 acceptance): on a throttled phone
// network the live page and the venue's own tip page show an enabled tip button within 3 s. A laptop
// is faster than a phone in a bar, so this is a tripwire for regressions, not proof of the target.
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { createTestArtist, createTestVenue, deleteTestArtist, deleteTestVenue, type TestArtist, type TestVenue } from "../helpers/accounts";
import { env } from "../helpers/env";
import { setUpLiveArtist, startLiveShow } from "../helpers/live-show";

// A phone in Salta: the short link's redirect lands on the Spanish page.
test.use({ locale: "es-AR" });

let sql: postgres.Sql;
let artist: TestArtist;
let show: Awaited<ReturnType<typeof startLiveShow>>;
let bar: TestVenue;

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "perf");
  await setUpLiveArtist(sql, artist, { titles: Array.from({ length: 30 }, (_, i) => `Song ${i + 1}`), lyrics: () => "[Am] la la" });
  show = await startLiveShow(artist);
});

test.afterAll(async () => {
  await show?.close();
  if (sql) await sql`delete from short_link where code = 'perf234'`;
  if (artist) await deleteTestArtist(sql, artist);
  if (bar) await deleteTestVenue(sql, bar);
  await sql?.end();
});

/** Ms from the address to the payment screen after one preset tap, on a throttled phone network. */
async function tipReadyAfter(page: Page, path: string, label: string) {
  // Warm the server once, so the number is the network's, not a cold Node process.
  await page.goto(path);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.clearBrowserCache");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });

  const start = Date.now();
  await page.goto(path, { waitUntil: "commit" });
  // The middle preset: three dollars on the live page, its peso equivalent on the venue's.
  const button = page.locator('a[href^="#tip="]').nth(1);
  await expect(button).toBeVisible({ timeout: 10_000 });
  // One tap as soon as the button shows, even before the page is interactive: the amount waits in
  // the address and the payment screen opens once the island is ready. The clock stops there.
  await button.click();
  await expect(page.getByRole("button", { name: /Ya lo mandé/ })).toBeVisible({ timeout: 10_000 });
  const elapsed = Date.now() - start;

  await page.waitForLoadState("load");
  const transferred = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((e) => (e as PerformanceResourceTiming).initiatorType === "script")
      .reduce((sum, e) => sum + (e as PerformanceResourceTiming).transferSize, 0),
  );
  console.log(`${label}: interactive tip button after ${elapsed} ms; scripts transferred ${Math.round(transferred / 1024)} kB`);
  return elapsed;
}

test("on slow mobile data the tip button is ready in under 3 seconds from the stage QR", async ({ page }) => {
  // The stage QR carries a short link: its redirect and the locale redirect are inside the budget.
  await sql`insert into short_link (code, target_kind, target_id) values ('perf234', 'artist_live', ${artist.artistId}) on conflict (code) do update set target_kind = excluded.target_kind, target_id = excluded.target_id`;
  expect(await tipReadyAfter(page, "/q/perf234", "live page from the QR")).toBeLessThan(3000);
});

test("on slow mobile data the venue's own tip page is ready in under 3 seconds", async ({ page }) => {
  bar = await createTestVenue(sql, "perf");
  await sql`update account set modules = ${sql.json({ venue_tips: true })} where id = ${bar.accountId}`;
  await sql`insert into payout_method (owner_kind, owner_id, type, label, value, currency) values ('venue', ${bar.venueId}, 'alias_cvu', '', 'equipo.perf', 'ARS')`;
  expect(await tipReadyAfter(page, `/es/v/${bar.slug}/tip`, "venue tip page")).toBeLessThan(3000);
});

test("on slow mobile data the profile is readable in under 3 seconds", async ({ page }) => {
  await sql`update account set modules = ${sql.json({ artist_profile: true, live: true, tips: true })} where id = ${artist.accountId}`;
  await page.goto(`/es/a/${artist.slug}`);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.clearBrowserCache");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });

  const start = Date.now();
  await page.goto(`/es/a/${artist.slug}`, { waitUntil: "commit" });
  // Server HTML: the name and the way to the live show are there before any script runs.
  await expect(page.getByRole("link", { name: /Tocando ahora/ })).toBeVisible({ timeout: 10_000 });
  const elapsed = Date.now() - start;
  console.log(`profile: readable after ${elapsed} ms`);
  expect(elapsed).toBeLessThan(3000);
});
