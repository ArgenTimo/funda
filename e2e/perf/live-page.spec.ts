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
  const button = page.getByRole("button", { name: /US\$\s?3/ });
  await expect(button).toBeEnabled({ timeout: 10_000 });
  // Interactive means the island answers a tap: a tap before hydration does nothing, so tap again
  // every 100 ms the way an impatient listener would, and stop the clock when the payout screen opens.
  const sent = page.getByRole("button", { name: /Ya lo mandé/ });
  await expect
    .poll(
      async () => {
        if (await sent.isVisible()) return true;
        await button.click({ timeout: 1000 }).catch(() => {});
        return sent.isVisible();
      },
      { timeout: 10_000, intervals: [100] },
    )
    .toBe(true);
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
