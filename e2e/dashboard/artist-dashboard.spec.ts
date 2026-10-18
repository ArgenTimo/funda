// The artist signs in with a magic link and runs the dashboard (docs/07 step 3, docs/01 "Artist —
// dashboard"). One test artist per run, removed afterwards.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import en from "../../messages/en.json" with { type: "json" };
import es from "../../messages/es.json" with { type: "json" };
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { latestSignInLink } from "../helpers/mail";

const d = en.dashboard;
const PRIVATE_LYRICS = `e2e-private-lyrics-${Date.now()}`;

let sql: postgres.Sql;
let artist: TestArtist;
let context: BrowserContext;
let page: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "dash");
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  await context?.close();
  if (artist) await deleteTestArtist(sql, artist);
  await sql?.end();
});

/** Click a submit button and wait for its server action to answer, so no check reads a stale page. */
async function submit(button: Locator) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), button.click()]);
  await page.waitForLoadState();
}

async function saved() {
  await expect(page.getByRole("main").getByRole("status")).toHaveText(d.feedback.saved);
}

test("the dashboard is closed without a session", async ({ browser }) => {
  const anonymous = await browser.newContext();
  const other = await anonymous.newPage();
  await other.goto("/en/dashboard/repertoire");
  await expect(other).toHaveURL(/\/en\/sign-in$/);
  await anonymous.close();
});

test("an unknown email gets the same answer and no mail", async ({ browser }) => {
  const anonymous = await browser.newContext();
  const other = await anonymous.newPage();
  const nobody = `nobody-${Date.now()}@funda.example`;
  await other.goto("/en/sign-in");
  await other.getByLabel(en.signIn.email).fill(nobody);
  await other.getByRole("button", { name: en.signIn.submit }).click();
  await expect(other.getByRole("main").getByRole("status")).toHaveText(en.signIn.sent);
  // Nobody registers by asking for a link: no Auth user appears.
  const users = await sql`select id from auth.users where email = ${nobody}`;
  expect(users).toHaveLength(0);
  await anonymous.close();
});

test("sign in with a magic link", async () => {
  const before = new Date(Date.now() - 1000);
  await page.goto("/en/sign-in");
  await page.getByLabel(en.signIn.email).fill(artist.email);
  await submit(page.getByRole("button", { name: en.signIn.submit }));
  await expect(page.getByRole("main").getByRole("status")).toHaveText(en.signIn.sent);

  await page.goto(await latestSignInLink(artist.email, before));
  await expect(page).toHaveURL(/\/en\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(d.home.title);
});

test("profile: save and see it after a reload", async () => {
  await page.goto("/en/dashboard/profile");
  await page.getByLabel(d.profile.tagline).fill("Depressive rock in a bass-baritone");
  await page.getByLabel(d.profile.social.instagram).fill("@e2e.artist");
  await submit(page.getByRole("button", { name: d.profile.save }));
  await saved();
  await page.reload();
  await expect(page.getByLabel(d.profile.tagline)).toHaveValue("Depressive rock in a bass-baritone");
  await expect(page.getByLabel(d.profile.social.instagram)).toHaveValue("@e2e.artist");
});

test("profile: a link that is not https is refused with a reason", async () => {
  await page.goto("/en/dashboard/profile");
  await page.getByLabel(d.profile.photoUrl).fill("http://example.com/photo.jpg");
  await submit(page.getByRole("button", { name: d.profile.save }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.photoUrl);
});

test("rates: an Argentine amount is stored in minor units", async () => {
  await page.goto("/en/dashboard/rates");
  await page.getByLabel(d.rates.currency).selectOption("ARS");
  await page.getByLabel(d.rates.barGigMode).selectOption("fixed");
  await page.getByLabel(d.rates.barGig, { exact: true }).fill("1.500");
  await submit(page.getByRole("button", { name: d.rates.save }));
  await saved();
  const [row] = await sql`select rates from artist where id = ${artist.artistId}`;
  expect(row!.rates).toMatchObject({ currency: "ARS", bar_gig_mode: "fixed", bar_gig: 150000 });
  await expect(page.getByLabel(d.rates.barGig, { exact: true })).toHaveValue("1500.00");
});

test("repertoire: add a song with private lyrics; they stay private", async ({ request }) => {
  await page.goto("/en/dashboard/repertoire");
  await page.getByText(d.repertoire.add).click();
  await page.getByLabel(d.repertoire.songTitle).fill("Enjoy the Silence");
  await page.getByLabel(d.repertoire.originalArtist).fill("Depeche Mode");
  await page.getByLabel(d.repertoire.duration).fill("4:15");
  await page.getByLabel(d.repertoire.lyricsChords).fill(`[Am] Words like violence ${PRIVATE_LYRICS}`);
  await submit(page.getByRole("button", { name: d.repertoire.addSubmit }));
  await saved();

  await page.getByRole("link", { name: /Enjoy the Silence/ }).click();
  await expect(page.getByLabel(d.repertoire.lyricsChords)).toHaveValue(`[Am] Words like violence ${PRIVATE_LYRICS}`);
  await expect(page.getByLabel(d.repertoire.duration)).toHaveValue("4:15");

  // The public surface has the song but never the lyrics.
  const anon = { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}` };
  const body = await (await request.get(`${env.supabaseUrl}/rest/v1/public_song?artist_id=eq.${artist.artistId}`, { headers: anon })).text();
  expect(body).toContain("Enjoy the Silence");
  expect(body).not.toContain(PRIVATE_LYRICS);
});

test("repertoire: a removed song leaves the public list and can come back", async ({ request }) => {
  await page.goto("/en/dashboard/repertoire");
  await submit(page.getByRole("listitem").filter({ hasText: "Enjoy the Silence" }).getByRole("button", { name: d.repertoire.archive }));
  await saved();
  await expect(page.getByRole("heading", { name: d.repertoire.archived })).toBeVisible();
  const anon = { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! };
  const rows = (await (await request.get(`${env.supabaseUrl}/rest/v1/public_song?artist_id=eq.${artist.artistId}`, { headers: anon })).json()) as unknown[];
  expect(rows).toHaveLength(0);
  await submit(page.getByRole("button", { name: d.repertoire.restore }));
  await saved();
  await expect(page.getByRole("link", { name: /Enjoy the Silence/ })).toBeVisible();
});

test("payout methods: a link must be https; then it is listed and can be turned off", async () => {
  await page.goto("/en/dashboard/payouts");
  const add = page.locator("details").filter({ hasText: d.payouts.add });
  await add.getByLabel(d.payouts.type).selectOption("mp_link");
  await add.getByLabel(d.payouts.label).fill("Mercado Pago (a friend)");
  await add.getByLabel(d.payouts.value).fill("link.mercadopago.com.ar/friend");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.value);

  await add.getByLabel(d.payouts.label).fill("Mercado Pago (a friend)");
  await add.getByLabel(d.payouts.value).fill("https://link.mercadopago.com.ar/friend");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await saved();
  await submit(page.getByRole("button", { name: d.payouts.disable }));
  await saved();
  await expect(page.getByText(d.payouts.off)).toBeVisible();
});

test("schedule: add a show, then cancel it", async () => {
  await page.goto("/en/dashboard/schedule");
  const add = page.locator("details").filter({ hasText: d.schedule.add });
  await add.getByLabel(d.schedule.venue).selectOption({ label: "Sample Bar Centre" });
  await add.getByLabel(d.schedule.startsAt).fill("2030-05-10T21:00");
  await add.getByLabel(d.schedule.endsAt).fill("2030-05-10T20:00");
  await submit(add.getByRole("button", { name: d.schedule.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.endsAt);

  await add.getByLabel(d.schedule.venue).selectOption({ label: "Sample Bar Centre" });
  await add.getByLabel(d.schedule.startsAt).fill("2030-05-10T21:00");
  await add.getByLabel(d.schedule.endsAt).fill("2030-05-10T23:30");
  await submit(add.getByRole("button", { name: d.schedule.addSubmit }));
  await saved();
  const [show] = await sql`select starts_at, status from performance where artist_id = ${artist.artistId}`;
  // 21:00 in Salta is 00:00 UTC the next day.
  expect((show!.starts_at as Date).toISOString()).toBe("2030-05-11T00:00:00.000Z");
  expect(show!.status).toBe("scheduled");

  await submit(page.getByRole("button", { name: d.schedule.cancel }));
  await saved();
  await expect(page.getByRole("heading", { name: d.schedule.past })).toBeVisible();
  const [after] = await sql`select status from performance where artist_id = ${artist.artistId}`;
  expect(after!.status).toBe("cancelled");
});

test("availability: add a weekly slot and delete it", async () => {
  await page.goto("/en/dashboard/availability");
  await page.getByLabel(d.availability.startsAt).fill("2030-05-14T20:00");
  await page.getByLabel(d.availability.endsAt).fill("2030-05-14T23:00");
  await page.getByLabel(d.availability.weekly).check();
  await submit(page.getByRole("button", { name: d.availability.addSubmit }));
  await saved();
  await expect(page.getByRole("listitem").filter({ hasText: /Tuesday/ })).toBeVisible();
  await submit(page.getByRole("button", { name: d.availability.delete }));
  await saved();
  const slots = await sql`select id from availability_slot where artist_id = ${artist.artistId}`;
  expect(slots).toHaveLength(0);
});

test("settings: Spanish and a module turned off stick to the account", async () => {
  await page.goto("/en/dashboard/settings");
  await page.getByLabel(d.settings.language).selectOption("es");
  await page.getByLabel(d.settings.moduleNames.live).check();
  await page.getByLabel(d.settings.moduleNames.tips).uncheck();
  await submit(page.getByRole("button", { name: d.settings.save }));
  await expect(page).toHaveURL(/\/es\/dashboard\/settings\?status=saved$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(es.dashboard.settings.title);
  const [row] = await sql`select locale, modules from account where id = ${artist.accountId}`;
  expect(row!.locale).toBe("es");
  expect(row!.modules).toMatchObject({ live: true, tips: false });
});

test("sign out closes the dashboard again", async () => {
  await page.goto("/es/dashboard");
  await submit(page.getByRole("button", { name: es.dashboard.signOut }));
  await expect(page).toHaveURL(/\/es$/);
  await page.goto("/es/dashboard");
  await expect(page).toHaveURL(/\/es\/sign-in$/);
});
