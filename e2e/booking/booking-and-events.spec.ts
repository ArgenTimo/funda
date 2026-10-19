// The booking page for bars and the private event form (docs/07 step 7, docs/01): a stranger asks for
// a date or invites the artist without an account; the request is stored for the artist's inbox.
// Rates show only when the artist shows them to bars; lyrics never (CLAUDE.md rule 3).
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import es from "../../messages/es.json" with { type: "json" };
import { utcToZonedLocal, zonedSpan } from "../../lib/time";
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { insertSongs } from "../helpers/listener-rows";
import { PASSING_CHALLENGE } from "../helpers/turnstile";

const b = es.booking;
const ev = es.event;
const MARKER = `e2e-booking-lyrics-${Date.now()}`;

let sql: postgres.Sql;
let artist: TestArtist;

test.describe.configure({ mode: "serial" });

/** "YYYY-MM-DD" in Salta, `days` from today. */
const dayFromNow = (days: number) => utcToZonedLocal(new Date(Date.now() + days * 24 * 60 * 60 * 1000)).slice(0, 10);

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "booking");
  await sql`update account set modules = ${sql.json({ artist_profile: true, booking: true, events: true })} where id = ${artist.accountId}`;
  await insertSongs(sql, artist.artistId, Array.from({ length: 12 }, (_, i) => `Tema ${i + 1}`), () => `[Am] ${MARKER}`);
  await sql`
    update artist set tagline = 'Folklore y rock', video_url = 'https://youtu.be/abc123', terms_text = 'Toco por amor al arte; comida y propinas bienvenidas.',
      visible_to_venues = true,
      rates = ${sql.json({ items: [{ id: "r1", label: "Noche de bar", kind: "tips" }, { id: "r2", label: "Casamiento", kind: "from", amount: 20000000, currency: "ARS" }, { id: "r3", label: "Dos sets", kind: "per_set", amount: 5000000, currency: "ARS" }, { id: "r4", label: "Broken line", kind: "fixed" }], note: "Sonido incluido" })}
    where id = ${artist.artistId}`;
  // Two one-off free nights; a show already planned on the second one.
  const one = zonedSpan(dayFromNow(3), "21:00", "23:30")!;
  const two = zonedSpan(dayFromNow(4), "21:00", "23:30")!;
  await sql`insert into availability_slot (artist_id, starts_at, ends_at) values (${artist.artistId}, ${one.startsAt}, ${one.endsAt}), (${artist.artistId}, ${two.startsAt}, ${two.endsAt})`;
  await sql`insert into performance (artist_id, starts_at, status) values (${artist.artistId}, ${new Date(two.startsAt.getTime() + 30 * 60 * 1000)}, 'scheduled')`;
  await sql`insert into review (artist_id, rating, text, author_kind) values (${artist.artistId}, 5, 'Llenó el bar', 'venue')`;
});

test.afterAll(async () => {
  if (artist) await deleteTestArtist(sql, artist);
  await sql?.end();
});

test("a bar owner sees songs, terms, rates and free dates, then books one in a few taps", async ({ page }) => {
  await page.goto(`/es/a/${artist.slug}/venues`);
  await expect(page.getByRole("heading", { level: 1, name: "E2E booking" })).toBeVisible();
  await expect(page.getByRole("link", { name: b.video })).toHaveAttribute("href", "https://youtu.be/abc123");
  const songs = page.locator("section").filter({ has: page.getByRole("heading", { name: b.songs }) }).getByRole("listitem");
  await expect(songs).toHaveCount(10);
  await expect(page.getByText("Toco por amor al arte")).toBeVisible();
  await expect(page.getByText("A la gorra")).toBeVisible();
  await expect(page.getByText(/desde \$\s?200\.000/)).toBeVisible();
  await expect(page.getByText(/\$\s?50\.000 por set/)).toBeVisible();
  // A priced line without an amount is not shown as something it is not.
  await expect(page.getByText("Broken line")).toHaveCount(0);
  await expect(page.getByText("Sonido incluido")).toBeVisible();
  await expect(page.getByText("Llenó el bar")).toBeVisible();
  expect(await page.content()).not.toContain(MARKER);

  // The night with a show already planned is not offered.
  const slots = page.getByRole("button", { name: new RegExp(b.pick) });
  await expect(slots).toHaveCount(1);
  await slots.first().click();
  await expect(page.getByLabel(b.form.date, { exact: true })).toHaveValue(dayFromNow(3));
  await expect(page.getByLabel(b.form.from)).toHaveValue("21:00");
  await expect(page.getByLabel(b.form.to)).toHaveValue("23:30");
  await page.getByLabel(b.form.venueName).fill("Bar La Esquina");
  await page.getByLabel(b.form.contact).fill("+54 9 387 555-0101");
  await page.getByLabel(b.form.message).fill("Viernes con folklore");
  await page.getByRole("button", { name: b.form.send }).click();
  await expect(page.getByText("¡Listo! El artista te va a escribir a +54 9 387 555-0101.")).toBeVisible({ timeout: 15_000 });

  const rows = await sql`select venue_name, contact, starts_at, ends_at, message, status, device_hash from booking_request where artist_id = ${artist.artistId}`;
  expect(rows).toHaveLength(1);
  const expected = zonedSpan(dayFromNow(3), "21:00", "23:30")!;
  expect(rows[0]).toMatchObject({ venue_name: "Bar La Esquina", contact: "+54 9 387 555-0101", message: "Viernes con folklore", status: "new" });
  expect(new Date(rows[0]!.starts_at as Date).toISOString()).toBe(expected.startsAt.toISOString());
  expect(new Date(rows[0]!.ends_at as Date).toISOString()).toBe(expected.endsAt.toISOString());
  expect(rows[0]!.device_hash).toMatch(/^[0-9a-f]{64}$/);
});

test("without the rates shown to bars, the booking page has no rates; with booking off, no page", async ({ page }) => {
  await sql`update artist set visible_to_venues = false where id = ${artist.artistId}`;
  await page.goto(`/es/a/${artist.slug}/venues`);
  await expect(page.getByRole("heading", { name: b.rates })).toHaveCount(0);
  await expect(page.getByText("Casamiento")).toHaveCount(0);
  await sql`update account set modules = ${sql.json({ artist_profile: true, booking: false, events: true })} where id = ${artist.accountId}`;
  expect((await page.goto(`/es/a/${artist.slug}/venues`))?.status()).toBe(404);
  await sql`update account set modules = ${sql.json({ artist_profile: true, booking: true, events: true })} where id = ${artist.accountId}`;
});

test("from the profile, a listener invites the artist to a birthday", async ({ page }) => {
  await page.goto(`/es/a/${artist.slug}`);
  await page.getByRole("link", { name: es.profile.invite.replace("{name}", "E2E booking") }).click();
  await expect(page).toHaveURL(new RegExp(`/es/a/${artist.slug}/event$`));

  // A date that has passed is refused with words, nothing stored.
  await page.getByLabel(ev.date, { exact: true }).fill(dayFromNow(-2));
  await page.getByLabel(ev.time).fill("20:00");
  await page.getByLabel(ev.city).fill("Salta");
  await page.getByLabel(ev.contact).fill("@maria.cumple");
  await page.getByRole("button", { name: ev.send }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(ev.errors.in_past, { timeout: 15_000 });

  await page.getByLabel(ev.date, { exact: true }).fill(dayFromNow(20));
  await page.getByLabel(ev.duration).selectOption({ label: "3 horas" });
  await page.getByLabel(ev.place).fill("Salón Los Ceibos");
  await page.getByLabel(ev.guests).fill("80");
  await page.getByLabel(ev.budget).fill("150.000");
  await page.getByRole("button", { name: ev.send }).click();
  await expect(page.getByText("¡Listo! El artista te va a escribir a @maria.cumple.")).toBeVisible({ timeout: 15_000 });

  const rows = await sql`select event_type, starts_at, duration_min, city, place, guests, budget, currency, contact, status from event_request where artist_id = ${artist.artistId}`;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ event_type: "birthday", duration_min: 180, city: "Salta", place: "Salón Los Ceibos", guests: 80, budget: "15000000", currency: "ARS", contact: "@maria.cumple", status: "new" });
  expect(utcToZonedLocal(new Date(rows[0]!.starts_at as Date))).toBe(`${dayFromNow(20)}T20:00`);
});

test("the routes refuse unknown fields, a budget without a currency and an artist without the module", async ({ page }) => {
  await page.goto(`/es/a/${artist.slug}/event`);
  const answers = await page.evaluate(
    async ([slug, date, challenge]) => {
      const post = async (path: string, body: object) => {
        const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, turnstileToken: challenge }) });
        return [response.status, ((await response.json()) as { error?: string }).error];
      };
      const event = { artistSlug: slug, eventType: "wedding", date, time: "20:00", durationMin: 120, city: "Salta", contact: "+5493875550101" };
      return [
        await post("/api/booking-request", { artistSlug: slug, venueName: "Bar", contact: "+5493875550101", date, from: "21:00", status: "accepted" }),
        await post("/api/event-request", { ...event, budget: 100 }),
        await post("/api/event-request", { ...event, artistSlug: "nobody-here" }),
      ];
    },
    [artist.slug, dayFromNow(30), PASSING_CHALLENGE],
  );
  expect(answers).toEqual([
    [400, "invalid"],
    [400, "invalid"],
    [404, "not_found"],
  ]);
  await sql`update account set modules = ${sql.json({ artist_profile: true, booking: true, events: false })} where id = ${artist.accountId}`;
  expect((await page.goto(`/es/a/${artist.slug}/event`))?.status()).toBe(404);
  await page.goto(`/es/a/${artist.slug}`);
  await expect(page.getByRole("link", { name: es.profile.invite.replace("{name}", "E2E booking") })).toHaveCount(0);
});

test("each page stands on its own with its neighbours off, and the live page invites too", async ({ page }) => {
  const modules = (m: Record<string, boolean>) => sql`update account set modules = ${sql.json(m)} where id = ${artist.accountId}`;
  // Booking alone: no link to an event form or a profile that are off.
  await modules({ booking: true });
  await page.goto(`/es/a/${artist.slug}/venues`);
  await expect(page.getByRole("heading", { level: 1, name: "E2E booking" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 }).getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("link", { name: b.eventLink })).toHaveCount(0);
  await expect(page.getByRole("button", { name: b.form.send })).toBeVisible();

  // Events alone: the form works without a profile or a booking page.
  await modules({ events: true });
  expect((await page.goto(`/es/a/${artist.slug}/event`))?.status()).toBe(200);
  await expect(page.getByRole("button", { name: ev.send })).toBeVisible();

  // The live page links the event form while events is on, and not otherwise.
  await modules({ live: true, events: true });
  await page.goto(`/es/a/${artist.slug}/live`);
  await page.getByRole("link", { name: es.live.invite.replace("{name}", "E2E booking") }).click();
  await expect(page).toHaveURL(new RegExp(`/es/a/${artist.slug}/event$`));
  await modules({ live: true });
  await page.goto(`/es/a/${artist.slug}/live`);
  await expect(page.getByRole("link", { name: es.live.invite.replace("{name}", "E2E booking") })).toHaveCount(0);
  await modules({ artist_profile: true, booking: true, events: true });
});

test("dates: a night already on can be asked for; a past one, an empty span or one too far ahead cannot", async ({ page }) => {
  const hour = 60 * 60 * 1000;
  const start = utcToZonedLocal(new Date(Date.now() - hour));
  const end = utcToZonedLocal(new Date(Date.now() + hour));
  await page.goto(`/es/a/${artist.slug}/venues`);
  const answers = await page.evaluate(
    async ([slug, challenge, date, from, to, yesterday, far]) => {
      const post = async (path: string, body: object) => {
        const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, turnstileToken: challenge }) });
        return [response.status, ((await response.json()) as { error?: string }).error ?? "ok"];
      };
      const bar = { artistSlug: slug, venueName: "Bar Now", contact: "+5493875550102" };
      return [
        await post("/api/booking-request", { ...bar, date, from, to }),
        await post("/api/booking-request", { ...bar, date: yesterday, from: "21:00", to: "23:00" }),
        await post("/api/booking-request", { ...bar, date: far, from: "21:00", to: "21:00" }),
        await post("/api/event-request", { artistSlug: slug, eventType: "other", date: far, time: "20:00", durationMin: 60, city: "Salta", contact: "+5493875550102" }),
      ];
    },
    [artist.slug, PASSING_CHALLENGE, start.slice(0, 10), start.slice(11), end.slice(11), dayFromNow(-1), dayFromNow(500)],
  );
  expect(answers).toEqual([
    [201, "ok"],
    [400, "in_past"],
    [400, "invalid"],
    [400, "too_far"],
  ]);
  expect(await sql`select venue_name from booking_request where artist_id = ${artist.artistId} and venue_name = 'Bar Now'`).toHaveLength(1);
});
