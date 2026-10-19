// A show "through the venue" seen from both dashboards (docs/05, docs/07 step 8): the venue admin
// signs in, checks a claim against the account, marks the cash paid out; the artist confirms it. And
// the venue's payout details, which a show through it needs.
import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import en from "../../messages/en.json" with { type: "json" };
import { createTestArtist, createTestVenue, deleteTestArtist, deleteTestVenue, type TestArtist, type TestVenue } from "../helpers/accounts";
import { env } from "../helpers/env";
import { setUpLiveArtist, startLiveShow } from "../helpers/live-show";
import { signIn } from "../helpers/session";

const t = en.dashboard.settlements;
const v = en.venue.home;

let sql: postgres.Sql;
let artist: TestArtist;
let bar: TestVenue;
let showId: string;
let claimId: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "settle-ui");
  bar = await createTestVenue(sql, "settle-ui");
  await setUpLiveArtist(sql, artist, { titles: ["Uno"], lyrics: () => "x", modules: { live: true, tips: true } });

  const live = await startLiveShow(artist);
  showId = live.showId;
  await sql`update performance set venue_id = ${bar.venueId}, payout_mode = 'via_venue', payout_venue_id = ${bar.venueId} where id = ${showId}`;
  const tip = async (amount: number, status: string) => {
    const [row] = await sql`
      insert into tip (performance_id, receiver_kind, artist_id, venue_id, amount, currency, amount_usd, amount_local, local_currency, device_hash, status, comment)
      values (${showId}, 'venue_for_artist', ${artist.artistId}, ${bar.venueId}, ${amount}, 'ARS', 1, ${amount}, 'ARS', ${`e2e-${randomUUID()}`}, ${status}, 'Gracias')
      returning id`;
    return row!.id as string;
  };
  await tip(1_500_00, "confirmed");
  claimId = await tip(2_000_00, "claimed");
  await live.end();
  await live.close();
});

test.afterAll(async () => {
  if (artist) await deleteTestArtist(sql, artist);
  if (bar) await deleteTestVenue(sql, bar);
  await sql?.end();
});

const settlementCard = (page: Page) => page.locator("[data-settlement]");

test("the venue admin lands on the venue, checks the claim, adds details and pays out", async ({ page }) => {
  await signIn(page, bar.email, /\/en\/venue$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(v.title);
  await expect(page.getByRole("banner")).toContainText(bar.name);
  // No details yet: listeners could not pay through this venue.
  await expect(page.getByText(v.noPayout)).toBeVisible();

  // The claim waits; paying out is refused until it is checked.
  const claim = page.locator(`[data-claim="${claimId}"]`);
  await expect(claim).toContainText("2,000");
  await expect(claim).toContainText("E2E settle-ui");
  await expect(settlementCard(page)).toContainText("1,500");
  await settlementCard(page).getByRole("button", { name: new RegExp(t.markPaidOut) }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(en.dashboard.feedback.errors.claimsPending);

  await claim.getByRole("button", { name: new RegExp(`^${v.arrived}`) }).click();
  await expect(page.getByText(v.claimsEmpty)).toBeVisible();
  await expect(settlementCard(page)).toContainText("3,500");
  await settlementCard(page).getByRole("button", { name: new RegExp(t.markPaidOut) }).click();
  await expect(settlementCard(page)).toContainText(t.status.paid_out);
  await expect(settlementCard(page)).toContainText(t.explain.venue.paid_out);

  // The venue's own payout details, on its own page.
  await page.getByRole("link", { name: en.venue.sections.payouts }).click();
  await page.getByLabel(en.dashboard.payouts.value).fill("bar.de.la.esquina");
  await page.getByLabel(en.dashboard.payouts.holderName).fill(bar.name);
  await page.getByRole("button", { name: en.dashboard.payouts.addSubmit }).click();
  await expect(page.getByText("bar.de.la.esquina")).toBeVisible();
  const [method] = await sql`select owner_kind, value from payout_method where owner_id = ${bar.venueId}`;
  expect(method).toEqual({ owner_kind: "venue", value: "bar.de.la.esquina" });
});

test("the artist sees what the venue paid, with every amount behind it, confirms, and has no venue dashboard", async ({ page }) => {
  await signIn(page, artist.email);
  await page.getByRole("link", { name: en.dashboard.sections.settlements }).first().click();
  await expect(page).toHaveURL(/\/en\/dashboard\/settlements$/);
  const card = settlementCard(page);
  await expect(card).toContainText(bar.name);
  await expect(card).toContainText("3,500");
  await expect(card).toContainText(t.explain.artist.paid_out);
  await card.getByText("2 payments behind the total").click();
  await expect(card.getByRole("listitem")).toHaveCount(2);
  await card.getByRole("button", { name: t.confirm }).click();
  await expect(card).toContainText(t.status.confirmed);
  await expect(card.getByRole("button", { name: t.confirm })).toHaveCount(0);
  expect((await sql`select status from settlement where performance_id = ${showId}`)[0]).toEqual({ status: "confirmed" });

  // An artist runs no venue: the venue dashboard sends them back to their own, still signed in (a
  // venue admin is sent from the artist dashboard to the venue's, as the first test's sign-in shows).
  await page.goto("/en/venue");
  await expect(page).toHaveURL(/\/en\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.dashboard.home.title);
});
