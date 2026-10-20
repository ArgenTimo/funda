// The venue's own tip page (docs/05 "Venue's own tips", docs/07 step 8): a venue with no artists at
// all opens it, a guest tips the staff in three taps through the real anonymous pipeline, and only
// that venue's admin confirms. The page is closed for a venue nobody runs or with the module off.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import en from "../../messages/en.json" with { type: "json" };
import es from "../../messages/es.json" with { type: "json" };
import { createDb } from "../../db/client";
import type { VenueActor } from "../../server/services/actor";
import * as venueTips from "../../server/services/venue-tips";
import { createTestVenue, deleteTestVenue, type TestVenue } from "../helpers/accounts";
import { env } from "../helpers/env";
import { signIn } from "../helpers/session";

const c = es.live.case;
const v = en.venue.tips;

let sql: postgres.Sql;
let handle: ReturnType<typeof createDb>;
let bar: TestVenue;
let otherBar: TestVenue;
let unrunSlug: string;

const venueActor = (x: TestVenue, modules = {}): VenueActor => ({ accountId: x.accountId, role: "venue_admin", modules, locale: null, theme: "system", artistId: null, venueId: x.venueId, venueName: x.name, venueSlug: x.slug });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  handle = createDb(env.databaseUrl, { max: 2 });
  bar = await createTestVenue(sql, "staff-tips");
  otherBar = await createTestVenue(sql, "staff-tips-other");
  unrunSlug = `e2e-unrun-${Date.now()}`;
  await sql`insert into venue (slug, name, city, country) values (${unrunSlug}, 'E2E Unrun', 'Salta', 'AR')`;
  await sql`insert into payout_method (owner_kind, owner_id, type, label, value, currency, holder_name) values ('venue', ${bar.venueId}, 'alias_cvu', '', 'equipo.del.bar', 'ARS', 'Equipo del bar')`;
});

test.afterAll(async () => {
  if (bar) await deleteTestVenue(sql, bar);
  if (otherBar) await deleteTestVenue(sql, otherBar);
  await sql`delete from venue where slug = ${unrunSlug}`;
  await handle?.close();
  await sql?.end();
});

const pageUrl = (slug: string) => `/es/v/${slug}/tip`;

test("the page is closed until the venue opens it, and for a venue nobody runs", async ({ page }) => {
  // The module is off for a new venue account.
  expect((await page.goto(pageUrl(bar.slug)))?.status()).toBe(404);
  expect((await page.goto(pageUrl(unrunSlug)))?.status()).toBe(404);
  await expect(venueTips.createVenueTip(handle.db, { venueSlug: bar.slug, amount: 100, currency: "USD" }, "e2e-device", new Date())).rejects.toMatchObject({ key: "not_found" });
  await expect(venueTips.createVenueTip(handle.db, { venueSlug: unrunSlug, amount: 100, currency: "USD" }, "e2e-device", new Date())).rejects.toMatchObject({ key: "not_found" });

  // Open, but with no payout details: the page says so and offers no case.
  await venueTips.setStaffTipPage(handle.db, venueActor(otherBar), true);
  await page.goto(pageUrl(otherBar.slug));
  await expect(page.getByText(es.venueTip.closed)).toBeVisible();
  await expect(page.locator('a[href^="#tip="]')).toHaveCount(0);
  await expect(venueTips.createVenueTip(handle.db, { venueSlug: otherBar.slug, amount: 100, currency: "USD" }, "e2e-device", new Date())).rejects.toMatchObject({ key: "no_payout" });
});

test("the venue opens its page, a guest tips the staff in three taps, the venue confirms it", async ({ page, browser }) => {
  // The admin opens the page from the dashboard: there is no artist anywhere in this.
  await signIn(page, bar.email, /\/en\/venue$/);
  await page.getByRole("link", { name: en.venue.sections.tips }).click();
  await expect(page.getByText(v.pageOff)).toBeVisible();
  await page.getByRole("button", { name: v.turnOn }).click();
  await expect(page.getByText(v.pageOn)).toBeVisible();
  await expect(page.getByRole("link", { name: v.openPage })).toHaveAttribute("href", `/en/v/${bar.slug}/tip`);

  // A guest on another phone: preset, the venue's alias, I sent it. No text field.
  const guest = await browser.newPage();
  await guest.goto(pageUrl(bar.slug));
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText(es.venueTip.title);
  await expect(guest.getByText(bar.name)).toBeVisible();
  // Pesos first: the guest is at a bar in Salta and the account is in pesos.
  await expect(guest.getByRole("button", { name: "ARS", pressed: true })).toBeVisible();
  await guest.locator('a[href^="#tip="]').nth(1).click();
  await expect(guest.getByText("equipo.del.bar")).toBeVisible();
  await expect(guest.getByText(c.throughVenue)).toHaveCount(0);
  await guest.getByRole("button", { name: c.sent }).click();
  await expect(guest.getByRole("heading", { name: c.thanks })).toBeVisible({ timeout: 15_000 });
  await expect(guest.getByText(c.forVenue.thanksHint)).toBeVisible();
  await guest.close();

  const [row] = await sql`select id, receiver_kind, artist_id, performance_id, status, amount, currency, local_currency from tip where venue_id = ${bar.venueId}`;
  expect(row).toMatchObject({ receiver_kind: "venue", artist_id: null, performance_id: null, status: "claimed", currency: "ARS", local_currency: "ARS" });

  // The venue checks its account and answers.
  await page.reload();
  const claim = page.locator(`[data-staff-tip="${row!.id}"]`);
  await expect(claim).toBeVisible();
  await claim.getByRole("button", { name: new RegExp(`^${v.arrived}`) }).click();
  await expect(page.getByText(v.toCheckEmpty)).toBeVisible();
  // The total is in the account's currency, the pesos the guest typed in the bank app.
  await expect(page.locator("[data-staff-total]")).toContainText("ARS");
  expect((await sql`select status, confirmed_by_account_id from tip where id = ${row!.id}`)[0]).toEqual({ status: "confirmed", confirmed_by_account_id: bar.accountId });
});

test("only the venue that received a staff tip can see or answer it", async () => {
  const [row] = await sql`select id from tip where venue_id = ${bar.venueId}`;
  await expect(venueTips.answerStaffTip(handle.db, venueActor(otherBar), row!.id as string, "rejected")).rejects.toThrow("not found");
  expect((await venueTips.listStaffTips(handle.db, venueActor(otherBar), new Date())).recent).toEqual([]);
  expect((await venueTips.listStaffTips(handle.db, venueActor(bar), new Date())).recent.map((t) => t.id)).toEqual([row!.id]);
  // Closing the page closes the endpoint too; what was received stays.
  await venueTips.setStaffTipPage(handle.db, venueActor(bar), false);
  await expect(venueTips.createVenueTip(handle.db, { venueSlug: bar.slug, amount: 100, currency: "USD" }, "e2e-device", new Date())).rejects.toMatchObject({ key: "not_found" });
  expect((await venueTips.listStaffTips(handle.db, venueActor(bar), new Date())).totals).toHaveLength(1);
});
