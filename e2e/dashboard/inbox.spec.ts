// The artist's inbox (docs/07 step 7, docs/01 "Artist — dashboard"): requests from the booking page
// and the event form, and reviews. Accepting a bar's request puts the night in the schedule; a
// private event stays off the public pages; a hidden review leaves them. Nobody else can answer.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";

import en from "../../messages/en.json" with { type: "json" };
import { createDb } from "../../db/client";
import type { ArtistActor } from "../../server/services/actor";
import { NotFoundError } from "../../server/services/actor";
import { answerBooking, answerEvent, setReviewHidden } from "../../server/services/inbox";
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { signIn } from "../helpers/session";
import { PASSING_CHALLENGE } from "../helpers/turnstile";

const t = en.dashboard.inbox;
const day = 24 * 60 * 60 * 1000;

let sql: postgres.Sql;
let handle: ReturnType<typeof createDb>;
let artist: TestArtist;
let intruder: TestArtist;
let context: BrowserContext;
let page: Page;
let venue: { id: string; name: string };
const ids = { known: "", unknown: "", doubtful: "", past: "", event: "", review: "" };

test.describe.configure({ mode: "serial" });

const actorOf = (a: TestArtist): ArtistActor => ({ accountId: a.accountId, artistId: a.artistId, role: "artist", modules: {}, locale: null, theme: "system" });

test.beforeAll(async ({ browser }) => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  handle = createDb(env.databaseUrl, { max: 2 });
  artist = await createTestArtist(sql, "inbox");
  intruder = await createTestArtist(sql, "inbox-intruder");
  await sql`update account set modules = ${sql.json({ artist_profile: true, booking: true, events: true })} where id = ${artist.accountId}`;
  const [v] = await sql`select id, name from venue order by name limit 1`;
  venue = { id: v!.id as string, name: v!.name as string };
  const starts = new Date(Date.now() + 6 * day);
  const [known] = await sql`insert into booking_request (artist_id, venue_name, contact, starts_at, ends_at, message)
    values (${artist.artistId}, ${venue.name.toUpperCase()}, '+54 9 387 555-0101', ${starts}, ${new Date(starts.getTime() + 3 * 60 * 60 * 1000)}, 'Viernes de folklore') returning id`;
  const [unknown] = await sql`insert into booking_request (artist_id, venue_name, contact, starts_at)
    values (${artist.artistId}, 'Bar Nuevo', '@bar.nuevo', ${new Date(Date.now() + 9 * day)}) returning id`;
  const [doubtful] = await sql`insert into booking_request (artist_id, venue_name, contact, starts_at)
    values (${artist.artistId}, 'Bar Dudoso', '+54 387 400-0000', ${new Date(Date.now() + 12 * day)}) returning id`;
  const [past] = await sql`insert into booking_request (artist_id, venue_name, contact, starts_at)
    values (${artist.artistId}, 'Bar Viejo', 'juan@barviejo.com', ${new Date(Date.now() - 2 * day)}) returning id`;
  const [event] = await sql`insert into event_request (artist_id, event_type, starts_at, duration_min, city, place, guests, budget, currency, contact)
    values (${artist.artistId}, 'wedding', ${new Date(Date.now() + 40 * day)}, 180, 'Salta', 'Finca Las Moras', 120, 50000000, 'ARS', 'maria@example.com') returning id`;
  const [review] = await sql`insert into review (artist_id, rating, text, author_kind, device_hash) values (${artist.artistId}, 2, 'Muy fuerte el sonido', 'listener', 'e2e-inbox-r1') returning id`;
  Object.assign(ids, { known: known!.id as string, unknown: unknown!.id as string, doubtful: doubtful!.id as string, past: past!.id as string, event: event!.id as string, review: review!.id as string });
  context = await browser.newContext();
  page = await context.newPage();
  await signIn(page, artist.email);
});

test.afterAll(async () => {
  await context?.close();
  for (const a of [artist, intruder]) if (a) await deleteTestArtist(sql, a);
  await handle?.close();
  await sql?.end();
});

const card = (text: string) => page.getByRole("listitem").filter({ hasText: text });

test("the dashboard counts new requests and the inbox lists them with a way to answer", async () => {
  await page.goto("/en/dashboard");
  await expect(page.getByText("5 new requests")).toBeVisible();
  await page.getByRole("link", { name: new RegExp(en.dashboard.sections.inbox) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible();
  await expect(card("Viernes de folklore").getByRole("link", { name: t.write.whatsapp })).toHaveAttribute("href", "https://wa.me/5493875550101");
  await expect(card("Bar Nuevo").getByRole("link", { name: t.write.instagram })).toHaveAttribute("href", "https://www.instagram.com/bar.nuevo");
  await expect(card("Finca Las Moras").getByRole("link", { name: t.write.email })).toHaveAttribute("href", "mailto:maria@example.com");
  await expect(card("Finca Las Moras")).toContainText("120 guests");
  await expect(card("Finca Las Moras")).toContainText("ARS");
  await expect(card("Muy fuerte el sonido")).toBeVisible();
  // New bar requests by date: the soonest night first, whatever arrived last.
  const bars = page.getByRole("region", { name: t.bookings }).getByRole("listitem");
  await expect(bars.first()).toContainText("Viernes de folklore");
});

test("accepting a bar's request puts the night in the schedule, at the venue it names", async () => {
  await card("Viernes de folklore").getByRole("button", { name: new RegExp(`^${t.acceptBooking}`) }).click();
  await expect(card("Viernes de folklore")).toContainText(t.status.accepted);
  await expect(card("Viernes de folklore")).toContainText(t.inSchedule);
  const [row] = await sql`select b.status, p.status as show_status, p.venue_id, p.source, p.starts_at = b.starts_at as same_start
    from booking_request b join performance p on p.id = b.performance_id where b.id = ${ids.known}`;
  expect(row).toEqual({ status: "accepted", show_status: "scheduled", venue_id: venue.id, source: "booking", same_start: true });
  // The profile now lists it where it will be.
  await page.goto(`/en/a/${artist.slug}`);
  await expect(page.getByRole("listitem").filter({ hasText: venue.name })).toHaveCount(1);
});

test("an unknown bar's night goes in without a venue; once cancelled in Schedule the inbox stops saying it is there", async () => {
  await page.goto("/en/dashboard/inbox");
  await card("Bar Nuevo").getByRole("button", { name: new RegExp(`^${t.acceptBooking}`) }).click();
  await expect(card("Bar Nuevo")).toContainText(t.inSchedule);
  // The Agenda keeps the bar's own name.
  await page.goto("/en/dashboard/schedule");
  await expect(page.getByRole("listitem").filter({ hasText: "Bar Nuevo" })).toHaveCount(1);
  await page.goto("/en/dashboard/inbox");
  expect((await sql`select p.venue_id from booking_request b join performance p on p.id = b.performance_id where b.id = ${ids.unknown}`)[0]).toEqual({ venue_id: null });
  await sql`update performance set status = 'cancelled' where id = (select performance_id from booking_request where id = ${ids.unknown})`;
  await page.reload();
  await expect(card("Bar Nuevo")).toContainText(t.status.accepted);
  await expect(card("Bar Nuevo")).not.toContainText(t.inSchedule);
});

test("declining takes a second tap; a night that is over cannot be accepted", async () => {
  await page.goto("/en/dashboard/inbox");
  const decline = card("Bar Dudoso").getByRole("button", { name: new RegExp(`^${t.decline}`) });
  await decline.click();
  await expect(card("Bar Dudoso")).toContainText(t.status.new);
  await card("Bar Dudoso").getByRole("button", { name: new RegExp(`^${t.declineConfirm}`) }).click();
  await expect(card("Bar Dudoso")).toContainText(t.status.declined);
  await expect(card("Bar Dudoso").getByRole("button")).toHaveCount(0);

  await card("Bar Viejo").getByRole("button", { name: new RegExp(`^${t.acceptBooking}`) }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(en.dashboard.feedback.errors.startsInPast);
  expect((await sql`select status, performance_id from booking_request where id = ${ids.past}`)[0]).toEqual({ status: "new", performance_id: null });
});

test("a private event is accepted without going on the public schedule; cancelling a bar's night cancels its show", async () => {
  await page.goto("/en/dashboard/inbox");
  const shows = async () => (await sql`select count(*)::int as n from performance where artist_id = ${artist.artistId}`)[0]!.n as number;
  const before = await shows();
  await card("Finca Las Moras").getByRole("button", { name: new RegExp(`^${t.accept}`) }).click();
  await expect(card("Finca Las Moras")).toContainText(t.status.accepted);
  expect(await shows()).toBe(before);
  // Not on the public schedule, but in the artist's own Agenda so the night is not booked twice.
  await page.goto("/en/dashboard/schedule");
  await expect(page.getByRole("region", { name: en.dashboard.schedule.privateEvents }).getByRole("listitem")).toContainText(["Wedding · Salta"]);
  await page.goto("/en/dashboard/inbox");

  await card("Viernes de folklore").getByRole("button", { name: new RegExp(`^${t.cancel}`) }).click();
  await card("Viernes de folklore").getByRole("button", { name: new RegExp(`^${t.cancelConfirm}`) }).click();
  await expect(card("Viernes de folklore")).toContainText(t.status.cancelled);
  const [row] = await sql`select p.status from booking_request b join performance p on p.id = b.performance_id where b.id = ${ids.known}`;
  expect(row!.status).toBe("cancelled");
});

test("a hidden review leaves the public pages and can come back", async () => {
  await page.goto("/en/dashboard/inbox");
  await card("Muy fuerte el sonido").getByRole("button", { name: t.hide }).click();
  await expect(card("Muy fuerte el sonido")).toContainText(t.hidden);
  await page.goto(`/en/a/${artist.slug}`);
  await expect(page.getByText("Muy fuerte el sonido")).toHaveCount(0);
  await page.goto("/en/dashboard/inbox");
  await card("Muy fuerte el sonido").getByRole("button", { name: t.show }).click();
  await expect(card("Muy fuerte el sonido")).not.toContainText(t.hidden);
  await page.goto(`/en/a/${artist.slug}`);
  await expect(page.getByText("Muy fuerte el sonido")).toBeVisible();
});

test("another artist can answer none of it", async () => {
  const theirs = actorOf(intruder);
  const refused = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e instanceof NotFoundError);
  expect(await refused(answerBooking(handle.db, theirs, ids.doubtful, "accepted", new Date()))).toBe(true);
  expect(await refused(answerEvent(handle.db, theirs, ids.event, "cancelled"))).toBe(true);
  expect(await refused(setReviewHidden(handle.db, theirs, ids.review, true))).toBe(true);
  const [booking] = await sql`select status from booking_request where id = ${ids.doubtful}`;
  const [event] = await sql`select status from event_request where id = ${ids.event}`;
  const [review] = await sql`select hidden from review where id = ${ids.review}`;
  expect([booking!.status, event!.status, review!.hidden]).toEqual(["declined", "accepted", false]);
});

test("a request sent from the event form shows up in the inbox as it was typed", async ({ browser }) => {
  // A stranger, in a browser of their own.
  const stranger = await browser.newPage();
  await stranger.goto(`/es/a/${artist.slug}/event`);
  const status = await stranger.evaluate(
    async ([slug, challenge, date]) =>
      (
        await fetch("/api/event-request", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ artistSlug: slug, eventType: "corporate", date, time: "19:30", durationMin: 90, city: "Cafayate", contact: "@empresa.vinos", turnstileToken: challenge }),
        })
      ).status,
    [artist.slug, PASSING_CHALLENGE, new Date(Date.now() + 50 * day).toISOString().slice(0, 10)],
  );
  expect(status).toBe(201);
  await stranger.close();
  await page.goto("/en/dashboard/inbox");
  const sent = card("Cafayate");
  await expect(sent).toContainText(t.types.corporate);
  await expect(sent).toContainText("1.5 hours");
  await expect(sent).toContainText(t.status.new);
  await expect(sent.getByRole("link", { name: t.write.instagram })).toHaveAttribute("href", "https://www.instagram.com/empresa.vinos");
});
