// QR codes and short links (docs/01 "QR codes and where they lead", docs/07 step 9): the dashboard
// shows one code per public page whose module is on; each code is a /q/ address that redirects to
// that page in the visitor's language, stays the same when the page is opened again, and survives
// the page moving. The venue's tip stand gets its own code.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import en from "../../messages/en.json" with { type: "json" };
import { createTestArtist, createTestVenue, deleteTestArtist, deleteTestVenue, type TestArtist, type TestVenue } from "../helpers/accounts";
import { env } from "../helpers/env";
import { signIn } from "../helpers/session";

const q = en.dashboard.qr;

let sql: postgres.Sql;
let artist: TestArtist;
let bar: TestVenue;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "qr");
  await sql`update account set modules = ${sql.json({ live: true, artist_profile: true, booking: true })} where id = ${artist.accountId}`;
  bar = await createTestVenue(sql, "qr");
});

test.afterAll(async () => {
  if (artist) {
    await sql`delete from short_link where target_id = ${artist.artistId}`;
    await deleteTestArtist(sql, artist);
  }
  if (bar) {
    await sql`delete from short_link where target_id = ${bar.venueId}`;
    await deleteTestVenue(sql, bar);
  }
  await sql?.end();
});

const codesOn = (page: import("@playwright/test").Page) => page.locator("[data-qr]").evaluateAll((items) => items.map((item) => item.getAttribute("data-qr")!));

test("the artist gets one code per page that is on, and each opens that page", async ({ page, request }) => {
  await signIn(page, artist.email);
  await page.getByRole("navigation").getByRole("link", { name: en.dashboard.sections.qr }).click();
  await expect(page.getByRole("heading", { level: 1, name: q.title })).toBeVisible();

  // Live, profile and booking are on; the event form is off and gets no code.
  for (const kind of ["artist_live", "artist_profile", "artist_venues"] as const) {
    await expect(page.getByRole("heading", { name: q.kinds[kind].title })).toBeVisible();
    await expect(page.getByRole("img", { name: `QR code: ${q.kinds[kind].title}` })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: q.kinds.artist_event.title })).toHaveCount(0);
  const urls = await codesOn(page);
  expect(urls).toHaveLength(3);
  for (const url of urls) expect(url).toMatch(/\/q\/[2-9a-hjkmnp-z]{7}$/);

  // The codes stay the same when the page is opened again: a printed card keeps working.
  await page.reload();
  expect(await codesOn(page)).toEqual(urls);

  // Scanning: the redirect is temporary, never cached, and lands on the page in the phone's language.
  const [live, profile, venues] = urls as [string, string, string];
  const hop = await request.get(live, { maxRedirects: 0 });
  expect(hop.status()).toBe(302);
  expect(hop.headers()["cache-control"]).toBe("no-store");
  expect(new URL(hop.headers().location!).pathname).toBe(`/a/${artist.slug}/live`);

  const phone = await page.context().browser()!.newContext({ locale: "es-AR" });
  const scan = await phone.newPage();
  await scan.goto(live);
  await expect(scan).toHaveURL(new RegExp(`/es/a/${artist.slug}/live$`));
  await scan.goto(profile);
  await expect(scan).toHaveURL(new RegExp(`/es/a/${artist.slug}$`));
  // A code typed from a photo of the card, in capitals, still opens.
  await scan.goto(venues.replace(/[^/]+$/, (code) => code.toUpperCase()));
  await expect(scan).toHaveURL(new RegExp(`/es/a/${artist.slug}/venues$`));

  // The page moves (a new slug): the same printed code follows it.
  const moved = `${artist.slug}-moved`;
  await sql`update artist set slug = ${moved} where id = ${artist.artistId}`;
  artist.slug = moved;
  await scan.goto(live);
  await expect(scan).toHaveURL(new RegExp(`/es/a/${moved}/live$`));

  // A disabled account has no public page, so its codes lead nowhere either.
  await sql`update account set disabled_at = now() where id = ${artist.accountId}`;
  expect((await scan.goto(live))?.status()).toBe(404);
  await sql`update account set disabled_at = null where id = ${artist.accountId}`;
  await phone.close();

  // The download links carry the same picture as a PNG and an SVG.
  const card = page.locator(`[data-qr="${live}"]`);
  await expect(card.getByRole("link", { name: q.downloadPng })).toHaveAttribute("href", /^data:image\/png;base64,/);
  await expect(card.getByRole("link", { name: q.downloadSvg })).toHaveAttribute("href", /^data:image\/svg\+xml/);
  // On this machine the address is local, and the page says a phone cannot open it.
  await expect(page.getByText(q.localOnly)).toBeVisible();
});

test("an unknown or malformed code shows the not-found page", async ({ page }) => {
  for (const code of ["zzzzzzz", "not-a-code", "abc"]) {
    const response = await page.goto(`/q/${code}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("the venue's tip stand gets a code while its page is open", async ({ page }) => {
  const t = en.venue.tips;
  await signIn(page, bar.email, /\/en\/venue$/);
  await page.goto("/en/venue/tips");
  await expect(page.getByRole("heading", { name: t.qrTitle })).toHaveCount(0);

  await page.getByRole("button", { name: t.turnOn }).click();
  await expect(page.getByRole("heading", { name: t.qrTitle })).toBeVisible();
  const [url] = await codesOn(page);
  expect(url).toMatch(/\/q\/[2-9a-hjkmnp-z]{7}$/);
  await page.goto(url!);
  await expect(page).toHaveURL(new RegExp(`/en/v/${bar.slug}/tip$`));

  // Closing the page hides the code; reopening it shows the same code again.
  await page.goto("/en/venue/tips");
  await page.getByRole("button", { name: t.turnOff }).click();
  await expect(page.getByRole("heading", { name: t.qrTitle })).toHaveCount(0);
  await page.getByRole("button", { name: t.turnOn }).click();
  await expect(page.getByRole("heading", { name: t.qrTitle })).toBeVisible();
  expect(await codesOn(page)).toEqual([url]);
});
