// Stage mode on a phone (docs/01 "Artist — stage mode", docs/07 step 4): start a show, Next shows the
// lyrics and reaches a listener's channel within 2 seconds, the queue is the artist's to order, the
// feed answers requests and tip claims, and the show ends with a second tap.
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";

import en from "../../messages/en.json" with { type: "json" };
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { insertRequest, insertSongs, insertTip } from "../helpers/listener-rows";
import { signIn } from "../helpers/session";

const s = en.stage;
const MARKER = `e2e-stage-ui-lyrics-${Date.now()}`;
const fill = (text: string, values: Record<string, string | number>) => Object.entries(values).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), text);

let sql: postgres.Sql;
let artist: TestArtist;
let context: BrowserContext;
let page: Page;
let songs: string[];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "stage-ui");
  // Long enough to scroll on a phone.
  const verses = Array.from({ length: 60 }, (_, i) => `[C] verse line ${i + 1}`).join("\n");
  songs = await insertSongs(sql, artist.artistId, ["First Song", "Second Song", "Third Song"], (title) => `[Am] ${title} line one\n[G] line two ${MARKER}\n${verses}`);
  context = await browser.newContext();
  page = await context.newPage();
  await signIn(page, artist.email);
});

test.afterAll(async () => {
  await context?.close();
  if (artist) await deleteTestArtist(sql, artist);
  await sql?.end();
});

const showId = async () => (await sql`select id from performance where artist_id = ${artist.artistId} and status = 'live'`)[0]?.id as string | undefined;

test("with live mode off, the stage says how to turn it on", async () => {
  await page.goto("/en/stage");
  await expect(page.getByText(s.moduleOff)).toBeVisible();
  await sql`update account set modules = ${sql.json({ live: true })} where id = ${artist.accountId}`;
  await page.goto("/en/dashboard");
  await page.getByRole("link", { name: en.dashboard.home.stage }).click();
  await expect(page).toHaveURL(/\/en\/stage$/);
});

test("start a show now and play the first song: lyrics fill the screen, listeners hear of it", async () => {
  await page.getByRole("button", { name: s.start.startNow }).click();
  await expect(page.getByRole("heading", { name: s.ready })).toBeVisible();
  const id = (await showId())!;

  const anon = createClient(env.supabaseUrl, env.anonKey);
  const channel: RealtimeChannel = anon.channel(`performance:${id}`);
  const heard = new Promise<{ current?: { title: string } }>((resolve) => {
    channel.on("broadcast", { event: "state" }, (m) => {
      const payload = m.payload as { current?: { title: string } };
      if (payload.current?.title === "First Song") resolve(payload);
    });
  });
  await new Promise<void>((resolve) => channel.subscribe((status) => status === "SUBSCRIBED" && resolve()));

  const tapped = Date.now();
  await page.getByRole("button", { name: fill(s.startWith, { title: "First Song" }) }).click();
  const payload = await heard;
  expect(Date.now() - tapped).toBeLessThan(2000);
  expect(JSON.stringify(payload)).not.toContain(MARKER);
  await anon.removeAllChannels();

  await expect(page.getByRole("heading", { level: 1, name: "First Song" })).toBeVisible();
  await expect(page.getByText(`line two ${MARKER}`)).toBeVisible();
  await expect(page.getByText("0:0", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: fill(s.nextWith, { title: "Second Song" }) })).toBeVisible();
});

test("auto-scroll moves the lyrics by itself, and a touch stops it", async () => {
  const box = page.locator("pre").locator("..");
  expect(await box.evaluate((el) => el.scrollTop)).toBe(0);
  await page.getByLabel(s.autoScroll).check();
  await expect.poll(() => box.evaluate((el) => el.scrollTop), { timeout: 5000 }).toBeGreaterThan(0);
  await box.dispatchEvent("wheel");
  await expect(page.getByLabel(s.autoScroll)).not.toBeChecked();
});

test("the queue is the artist's: play a song next, then Next plays it", async () => {
  await page.getByRole("button", { name: fill(s.tabs.queue, { count: 2 }), exact: true }).click();
  await page.getByRole("button", { name: fill(s.playNext, { title: "Third Song" }) }).click();
  await expect(page.getByRole("button", { name: fill(s.nextWith, { title: "Third Song" }) })).toBeVisible();
  await page.getByRole("button", { name: fill(s.nextWith, { title: "Third Song" }) }).click();
  await page.getByRole("button", { name: s.tabs.song, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Third Song" })).toBeVisible();
});

test("a request and a tip claim appear in the feed by themselves and are answered there", async () => {
  const id = (await showId())!;
  const requestId = await insertRequest(sql, id, songs[0]!, { comment: "for Maria" });
  const tipId = await insertTip(sql, artist.artistId, id, { comment: "great set" });
  // Polling brings them within a few seconds, with no reload.
  await expect(page.getByRole("button", { name: fill(s.tabs.feedWaiting, { count: 2 }) })).toBeVisible({ timeout: 12_000 });
  await page.getByRole("button", { name: fill(s.tabs.feedWaiting, { count: 2 }) }).click();
  await expect(page.getByText("for Maria")).toBeVisible();
  await page.getByRole("button", { name: s.feed.accept }).click();
  await expect(page.getByText(s.feed.requestStatus.accepted, { exact: false })).toBeVisible();
  await page.getByRole("button", { name: s.feed.confirmTip }).click();
  await expect(page.getByText("great set")).toBeHidden();
  expect((await sql`select status from song_request where id = ${requestId}`)[0]!.status).toBe("accepted");
  expect((await sql`select status from tip where id = ${tipId}`)[0]!.status).toBe("confirmed");
  // The accepted request waits in the queue.
  await page.getByRole("button", { name: fill(s.tabs.queue, { count: 2 }), exact: true }).click();
  await expect(page.getByText(s.origin.request, { exact: false })).toBeVisible();
});

test("ending the show takes a second tap and brings back the start screen", async () => {
  await page.getByRole("button", { name: s.end }).click();
  expect(await showId()).toBeTruthy();
  await page.getByRole("button", { name: s.endConfirm }).click();
  await expect(page.getByRole("button", { name: s.start.startNow })).toBeVisible();
  expect(await showId()).toBeUndefined();
});
