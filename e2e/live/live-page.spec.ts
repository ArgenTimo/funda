// The listener's live page (docs/01, docs/07 step 5): now playing that follows the stage within 2 s,
// a tip in three taps with no typing, a vote counted once per device, and nothing private in the
// page. Real Turnstile test keys and the real anonymous pipeline.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import es from "../../messages/es.json" with { type: "json" };
import { createDb } from "../../db/client";
import { storeRates } from "../../server/services/fx";
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { setUpLiveArtist, startLiveShow } from "../helpers/live-show";

const l = es.live;
const MARKER = `e2e-live-lyrics-${Date.now()}`;
const TITLES = ["Zamba de mi esperanza", "La López Pereyra", "Balderrama"];

let sql: postgres.Sql;
let artist: TestArtist;
let show: Awaited<ReturnType<typeof startLiveShow>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "live");
  await setUpLiveArtist(sql, artist, { titles: TITLES, lyrics: (title) => `[Am] ${title} ${MARKER}` });
  show = await startLiveShow(artist);
  // The rate the assertions below expect, newer than whatever the database already holds.
  const handle = createDb(env.databaseUrl, { max: 1 });
  await storeRates(handle.db, [{ currency: "ARS", rateType: "mep", rate: "1542.50000000", source: "e2e-live" }], new Date());
  await handle.close();
});

test.afterAll(async () => {
  await show?.close();
  await sql`delete from fx_rate where source = 'e2e-live'`;
  if (artist) await deleteTestArtist(sql, artist);
  await sql?.end();
});

const url = () => `/es/a/${artist.slug}/live`;

test("now playing, what comes next and the case are on the first screen; no lyrics anywhere", async ({ page }) => {
  const response = await page.goto(url());
  const html = await response!.text();
  expect(html).not.toContain(MARKER);
  await expect(page.getByRole("heading", { level: 1, name: TITLES[0] })).toBeInViewport();
  await expect(page.getByText(l.upNext.replace("{titles}", `${TITLES[1]} · ${TITLES[2]}`))).toBeVisible();
  await expect(page.getByRole("heading", { name: l.case.title })).toBeInViewport();
});

test("pressing Next on stage reaches the open page within 2 seconds", async ({ page }) => {
  await page.goto(url());
  await expect(page.getByRole("heading", { level: 1, name: TITLES[0] })).toBeVisible();
  // Let the socket join before the stage moves.
  await page.waitForTimeout(1500);
  const pressed = Date.now();
  await show.next();
  await expect(page.getByRole("heading", { level: 1, name: TITLES[1] })).toBeVisible({ timeout: 2000 });
  expect(Date.now() - pressed).toBeLessThan(2000);
  expect(await page.content()).not.toContain(MARKER);
});

test("a tip in three taps with no typing: preset, copy the alias, I sent it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(url());
  // Tap 1: three dollars.
  await page.getByRole("link", { name: /US\$\s?3/ }).click();
  await expect(page.getByText("ana.guitarra")).toBeVisible();
  await expect(page.getByText(l.case.holder.replace("{name}", "Ana Pérez"))).toBeVisible();
  // The peso equivalent at the seeded MEP rate (1542.5): about $ 4.628.
  await expect(page.getByText(/4\.62[78]/)).toBeVisible();
  // A reload (the phone dropping the tab while the bank app is open) keeps the payment screen.
  await page.reload();
  await expect(page.getByText("ana.guitarra")).toBeVisible();
  // Tap 2: copy.
  await page.getByRole("button", { name: l.case.copy, exact: true }).click();
  await expect(page.getByRole("button", { name: l.case.copied }).first()).toBeVisible();
  // Tap 3: I sent it.
  await page.getByRole("button", { name: l.case.sent }).click();
  await expect(page.getByRole("heading", { name: l.case.thanks })).toBeVisible({ timeout: 15_000 });

  const tips = await sql`select amount, currency, amount_usd, amount_local, local_currency, status, performance_id, receiver_kind, device_hash from tip where artist_id = ${artist.artistId}`;
  expect(tips).toEqual([
    expect.objectContaining({ amount: "300", currency: "USD", amount_usd: "300", amount_local: "462750", local_currency: "ARS", status: "claimed", performance_id: show.showId, receiver_kind: "artist" }),
  ]);
  expect(tips[0]!.device_hash).toMatch(/^[0-9a-f]{64}$/);
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "funda_device")).toMatchObject({ httpOnly: true, sameSite: "Lax" });
});

test("a vote counts once per device", async ({ page }) => {
  await page.goto(url());
  const title = TITLES[2]!;
  await page.getByRole("button", { name: l.vote.buttonLabel.replace("{title}", title) }).click();
  await expect(page.getByRole("button", { name: l.vote.votedLabel.replace("{title}", title) })).toBeDisabled({ timeout: 15_000 });
  await expect(page.getByText("1 persona lo quiere")).toBeVisible();
  // The same device again, straight to the API with a fresh token (the test keys accept the dummy
  // token Cloudflare documents): refused, and still one vote.
  const [song] = await sql`select id from song where artist_id = ${artist.artistId} and title = ${title}`;
  const again = await page.evaluate(async ([showId, songId]) => {
    const response = await fetch(`/api/p/${showId}/vote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ songId, turnstileToken: "XXXX.DUMMY.TOKEN.XXXX" }) });
    return { status: response.status, body: await response.json() };
  }, [show.showId, song!.id as string]);
  expect(again).toEqual({ status: 409, body: { error: "already_voted" } });
  const votes = await sql`select count(*)::int as n from vote where performance_id = ${show.showId}`;
  expect(votes[0]!.n).toBe(1);
});

test("without payout details there is no tip option at all", async ({ page }) => {
  await sql`update payout_method set enabled = false where owner_id = ${artist.artistId}`;
  await page.goto(url());
  await expect(page.getByRole("heading", { level: 1, name: TITLES[1] })).toBeVisible();
  await expect(page.getByRole("heading", { name: l.case.title })).toHaveCount(0);
  await sql`update payout_method set enabled = true where owner_id = ${artist.artistId}`;
});

test("after the show: a quiet page that still takes tips; with live off, no page", async ({ page }) => {
  await show.end();
  await page.goto(url());
  // Just after the show it says so (and still takes tips and reviews).
  await expect(page.getByRole("heading", { level: 1, name: l.ended })).toBeVisible();
  await expect(page.getByRole("heading", { name: l.case.title })).toBeVisible();
  await sql`update account set modules = ${sql.json({ tips: true })} where id = ${artist.accountId}`;
  const response = await page.goto(url());
  expect(response!.status()).toBe(404);
});
