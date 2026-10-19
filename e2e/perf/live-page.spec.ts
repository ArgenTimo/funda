// The mobile budget (mobile-first-public-pages skill, docs/07 acceptance): on a throttled phone
// network the live page shows an enabled tip button within 3 s. A laptop is faster than a phone in a
// bar, so this is a tripwire for regressions, not proof of the target.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { setUpLiveArtist, startLiveShow } from "../helpers/live-show";

let sql: postgres.Sql;
let artist: TestArtist;
let show: Awaited<ReturnType<typeof startLiveShow>>;

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "perf");
  await setUpLiveArtist(sql, artist, { titles: Array.from({ length: 30 }, (_, i) => `Song ${i + 1}`), lyrics: () => "[Am] la la" });
  show = await startLiveShow(artist);
});

test.afterAll(async () => {
  await show?.close();
  if (artist) await deleteTestArtist(sql, artist);
  await sql?.end();
});

test("on slow mobile data the tip button is ready in under 3 seconds", async ({ page }) => {
  // Warm the server once, so the number is the network's, not a cold Node process.
  await page.goto(`/es/a/${artist.slug}/live`);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.clearBrowserCache");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });

  const start = Date.now();
  await page.goto(`/es/a/${artist.slug}/live`, { waitUntil: "commit" });
  const button = page.getByRole("link", { name: /US\$\s?3/ });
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
  console.log(`live page: interactive tip button after ${elapsed} ms; scripts transferred ${Math.round(transferred / 1024)} kB`);
  expect(elapsed).toBeLessThan(3000);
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
