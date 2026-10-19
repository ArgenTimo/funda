// Song requests and reviews from the live page (docs/05 "Paid song request", docs/07 acceptance:
// pending → accepted → paid_claimed → paid_confirmed → played; a declined request never asks for
// money). The artist's side runs on the stage services, as stage mode would.
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import es from "../../messages/es.json" with { type: "json" };
import { createDb } from "../../db/client";
import { storeRates } from "../../server/services/fx";
import * as stage from "../../server/services/stage";
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { actorOf, setUpLiveArtist, startLiveShow } from "../helpers/live-show";

const r = es.live.request;
const v = es.live.review;
const MARKER = `e2e-request-lyrics-${Date.now()}`;

let sql: postgres.Sql;
let handle: ReturnType<typeof createDb>;
let artist: TestArtist;
let show: Awaited<ReturnType<typeof startLiveShow>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  handle = createDb(env.databaseUrl, { max: 2 });
  artist = await createTestArtist(sql, "requests");
  await setUpLiveArtist(sql, artist, {
    titles: ["Opening", "Paid Song", "Free Song"],
    lyrics: (title) => `${title} ${MARKER}`,
    modules: { live: true, tips: true, requests: true },
  });
  // US$3 minimum on one song; the other has none.
  await sql`update song set min_request_amount_usd = 300 where artist_id = ${artist.artistId} and title = 'Paid Song'`;
  await storeRates(handle.db, [{ currency: "ARS", rateType: "mep", rate: "1542.50000000", source: "e2e-requests" }], new Date());
  show = await startLiveShow(artist);
});

test.afterAll(async () => {
  await show?.close();
  await sql`delete from fx_rate where source = 'e2e-requests'`;
  if (artist) await deleteTestArtist(sql, artist);
  await handle?.close();
  await sql?.end();
});

const url = () => `/es/a/${artist.slug}/live`;
const status = (text: string) => text.replace(/\{position, plural.*\}\}/, "").trim();

async function requestSong(page: Page, title: string) {
  await page.goto(url());
  await page.locator("section").filter({ hasText: r.title }).locator("select").selectOption({ label: title });
  await page.getByLabel(r.comment).fill("Para María");
  await page.getByRole("button", { name: r.send }).click();
  await expect(page.getByRole("heading", { name: r.status.pending })).toBeVisible({ timeout: 15_000 });
  const [row] = await sql`select q.id, q.status, q.amount, q.currency, q.amount_usd, q.comment from song_request q join song s on s.id = q.song_id where s.title = ${title} and q.performance_id = ${show.showId} order by q.created_at desc limit 1`;
  return row!;
}

test("accept first, then pay: the page asks for money only after the artist says yes", async ({ page }) => {
  const request = await requestSong(page, "Paid Song");
  // Nothing typed in the amount: the minimum, US$3, offered in the account's pesos, rounded up.
  expect(request).toMatchObject({ status: "pending", currency: "ARS", amount: "462800", amount_usd: "300", comment: "Para María" });
  await expect(page.getByText("ana.guitarra")).toHaveCount(0);

  await stage.acceptRequest(handle.db, actorOf(artist), request.id as string);
  await expect(page.getByRole("heading", { name: /¡Aceptado! Sos el número 1/ })).toBeVisible({ timeout: 12_000 });
  await expect(page.getByText("ana.guitarra")).toBeVisible();

  await page.getByRole("button", { name: r.sent }).click();
  await expect(page.getByRole("heading", { name: /El artista va a confirmar el pago/ })).toBeVisible({ timeout: 15_000 });
  expect((await sql`select status from song_request where id = ${request.id}`)[0]!.status).toBe("paid_claimed");

  // The artist sees the money, plays the song: the listener's page follows to the end.
  await stage.confirmRequestPayment(handle.db, actorOf(artist), request.id as string);
  await stage.moveQueueItem(handle.db, actorOf(artist), (await stage.getStage(handle.db, actorOf(artist)))!.queue.find((q) => q.origin === "request")!.itemId, "next");
  await show.next();
  await expect(page.getByRole("heading", { name: /¡Está sonando tu tema!/ })).toBeVisible({ timeout: 12_000 });
  await show.next();
  await expect(page.getByRole("heading", { name: r.status.played })).toBeVisible({ timeout: 12_000 });
  expect((await sql`select status from song_request where id = ${request.id}`)[0]!.status).toBe("played");
  expect(await page.content()).not.toContain(MARKER);
});

let paidRequestId = "";

test("a declined paid request never shows payment details", async ({ page }) => {
  const request = await requestSong(page, "Paid Song");
  expect(Number(request.amount)).toBeGreaterThan(0);
  paidRequestId = request.id as string;
  await stage.declineRequest(handle.db, actorOf(artist), request.id as string);
  await expect(page.getByRole("heading", { name: status(r.status.declined) })).toBeVisible({ timeout: 12_000 });
  await expect(page.getByText("ana.guitarra")).toHaveCount(0);
  await expect(page.getByRole("button", { name: r.sent })).toHaveCount(0);
});

test("the API refuses an offer below the minimum and a status asked with the wrong token", async ({ page }) => {
  await page.goto(url());
  const [song] = await sql`select id from song where artist_id = ${artist.artistId} and title = 'Paid Song'`;
  const answers = await page.evaluate(
    async ([showId, songId, requestId]) => {
      const below = await fetch(`/api/p/${showId}/request`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId, amount: 100, currency: "USD", turnstileToken: "XXXX.DUMMY.TOKEN.XXXX" }),
      });
      // A real request, someone else's token: its status and its "I sent it" are both refused.
      const foreign = await fetch(`/api/request/${requestId}?token=${"x".repeat(32)}`);
      const paid = await fetch(`/api/request/${requestId}/paid`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "x".repeat(32), turnstileToken: "XXXX.DUMMY.TOKEN.XXXX" }),
      });
      return [below.status, await below.json(), foreign.status, paid.status];
    },
    [show.showId, song!.id as string, paidRequestId],
  );
  expect(answers).toEqual([400, { error: "below_minimum" }, 404, 404]);
  expect((await sql`select status from song_request where id = ${paidRequestId}`)[0]!.status).toBe("declined");
});

test("a review once per device, during the show and after it ends", async ({ page }) => {
  await show.end();
  await page.goto(url());
  await expect(page.getByRole("heading", { level: 1, name: es.live.ended })).toBeVisible();
  await page.getByRole("radio", { name: "4 estrellas" }).click();
  await page.getByLabel(v.text).fill("Hermosa voz");
  await page.getByRole("button", { name: v.send }).click();
  await expect(page.getByText(v.thanks)).toBeVisible({ timeout: 15_000 });
  const reviews = await sql`select rating, text, author_kind from review where performance_id = ${show.showId}`;
  expect(reviews).toEqual([{ rating: 4, text: "Hermosa voz", author_kind: "listener" }]);
  const again = await page.evaluate(async (showId) => {
    const response = await fetch("/api/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ performanceId: showId, rating: 1, turnstileToken: "XXXX.DUMMY.TOKEN.XXXX" }),
    });
    return [response.status, await response.json()];
  }, show.showId);
  expect(again).toEqual([409, { error: "already_reviewed" }]);

  // Past the 12-hour window the form is gone and the API says why.
  await sql`update performance set ends_at = now() - interval '13 hours' where id = ${show.showId}`;
  await page.goto(url());
  await expect(page.getByRole("heading", { name: v.title })).toHaveCount(0);
  const late = await page.evaluate(async (showId) => {
    const response = await fetch("/api/review", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "" },
      body: JSON.stringify({ performanceId: showId, rating: 5, turnstileToken: "XXXX.DUMMY.TOKEN.XXXX" }),
    });
    return [response.status, await response.json()];
  }, show.showId);
  expect(late).toEqual([409, { error: "window_closed" }]);
});
