// The public profile (docs/07 step 6, docs/04 `/a/[slug]`): who the artist is, where to hear them
// next and what people said. Rates and terms are for bars only (docs/08), lyrics never leave the
// artist (CLAUDE.md rule 3), and a block with nothing in it is not drawn (rule 5).
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import es from "../../messages/es.json" with { type: "json" };
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { setUpLiveArtist, startLiveShow } from "../helpers/live-show";

const t = es.profile;
const MARKER = `e2e-profile-secret-${Date.now()}`;

let sql: postgres.Sql;
let artist: TestArtist;
let bare: TestArtist;
let venueName = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "profile");
  bare = await createTestArtist(sql, "profile-bare");
  await setUpLiveArtist(sql, artist, { titles: ["Zamba"], lyrics: () => `[Am] ${MARKER}`, modules: { artist_profile: true, live: true } });
  await sql`update account set modules = ${sql.json({ artist_profile: true })} where id = ${bare.accountId}`;
  await sql`
    update artist set tagline = 'Folklore y rock en Salta', bio = 'Toco en bares desde 2015.', photo_url = 'https://images.example/ana.jpg',
      video_url = 'https://youtu.be/abc123', accent_color = '#c2410c', visible_to_venues = true,
      terms_text = ${`Terms ${MARKER}`},
      rates = ${sql.json({ items: [{ id: "r1", label: `Rate ${MARKER}`, kind: "fixed", amount: 5000000, currency: "ARS" }] })},
      socials = ${sql.json({ instagram: "@ana.guitarra", whatsapp: "+54 9 387 123-4567", tiktok: "javascript:alert(1)", website: "http://plain.example" })}
    where id = ${artist.artistId}`;

  const [venue] = await sql`select id, name from venue order by name limit 1`;
  venueName = venue!.name as string;
  const day = 24 * 60 * 60 * 1000;
  await sql`insert into performance (artist_id, venue_id, starts_at, status) values
    (${artist.artistId}, ${venue!.id}, ${new Date(Date.now() + 2 * day)}, 'scheduled'),
    (${artist.artistId}, null, ${new Date(Date.now() + 5 * day)}, 'scheduled'),
    (${artist.artistId}, ${venue!.id}, ${new Date(Date.now() + 3 * day)}, 'cancelled'),
    (${artist.artistId}, ${venue!.id}, ${new Date(Date.now() - 3 * day)}, 'scheduled')`;
  await sql`insert into review (artist_id, rating, text, author_kind, device_hash, hidden) values
    (${artist.artistId}, 5, 'Hermosa voz', 'listener', 'e2e-r1', false),
    (${artist.artistId}, 4, null, 'listener', 'e2e-r2', false),
    (${artist.artistId}, 4, 'Muy profesional', 'venue', null, false),
    (${artist.artistId}, 1, 'Hidden by an admin', 'listener', 'e2e-r3', true)`;
});

test.afterAll(async () => {
  if (artist) await deleteTestArtist(sql, artist);
  if (bare) await deleteTestArtist(sql, bare);
  await sql?.end();
});

test("the profile shows who, where next and what people said — and nothing meant for bars", async ({ page }) => {
  await page.goto(`/es/a/${artist.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: `E2E profile` })).toBeVisible();
  await expect(page.getByText("Folklore y rock en Salta")).toBeVisible();
  await expect(page.getByText("Toco en bares desde 2015.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Foto de E2E profile" })).toHaveAttribute("src", "https://images.example/ana.jpg");
  await expect(page.getByRole("link", { name: t.video })).toHaveAttribute("href", "https://youtu.be/abc123");
  await expect(page).toHaveTitle("E2E profile · música en vivo");

  // Only safe links: the made-up TikTok and the plain-http site are not drawn at all.
  const socials = page.locator("section").filter({ has: page.getByRole("heading", { name: t.socials }) }).getByRole("link");
  await expect(socials).toHaveCount(2);
  await expect(socials.nth(0)).toHaveAttribute("href", "https://www.instagram.com/ana.guitarra");
  await expect(socials.nth(0)).toContainText("@ana.guitarra");
  await expect(socials.nth(1)).toHaveAttribute("href", "https://wa.me/5493871234567");

  // Upcoming shows only, in order; cancelled and past ones are gone.
  const shows = page.locator("section").filter({ has: page.getByRole("heading", { name: t.schedule }) }).getByRole("listitem");
  await expect(shows).toHaveCount(2);
  await expect(shows.nth(0)).toContainText(venueName);
  await expect(shows.nth(1)).toContainText(t.noVenue);

  // Three visible reviews average 4.3; the one without words counts but is not listed; hidden is gone.
  await expect(page.getByText(/4,3 de 5 · 3 reseñas/)).toBeVisible();
  await expect(page.getByText("Hermosa voz")).toBeVisible();
  await expect(page.getByText("Muy profesional")).toBeVisible();
  await expect(page.getByText(t.fromVenue, { exact: false })).toBeVisible();
  await expect(page.getByText("Hidden by an admin")).toHaveCount(0);

  const html = await page.content();
  for (const secret of [MARKER, "5000000", "javascript:"]) expect(html).not.toContain(secret);
  await expect(page.getByRole("link", { name: t.liveNow })).toHaveCount(0);
});

test("while the artist plays, the profile leads to the live page and the live page back", async ({ page }) => {
  const show = await startLiveShow(artist);
  try {
    await page.goto(`/es/a/${artist.slug}`);
    await expect(page.getByRole("listitem").filter({ hasText: t.scheduleLive })).toHaveCount(1);
    await page.getByRole("link", { name: new RegExp(t.liveNow) }).click();
    await expect(page).toHaveURL(new RegExp(`/es/a/${artist.slug}/live$`));
    await page.getByRole("link", { name: es.live.about.replace("{name}", "E2E profile") }).click();
    await expect(page).toHaveURL(new RegExp(`/es/a/${artist.slug}$`));
    expect(await page.content()).not.toContain(MARKER);
  } finally {
    await show.end();
    await show.close();
  }
});

test("an artist with nothing filled in gets a clean page; with the module off there is no page", async ({ page }) => {
  await page.goto(`/en/a/${bare.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "E2E profile-bare" })).toBeVisible();
  await expect(page.getByText("No shows announced yet.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);
  await expect(page.getByRole("img")).toHaveCount(0);

  await sql`update account set modules = ${sql.json({ artist_profile: false, live: true })} where id = ${bare.accountId}`;
  const response = await page.goto(`/en/a/${bare.slug}`);
  expect(response?.status()).toBe(404);
  // The live page does not offer a way to a profile that is not there.
  await page.goto(`/en/a/${bare.slug}/live`);
  await expect(page.getByRole("link", { name: /About/ })).toHaveCount(0);
});
