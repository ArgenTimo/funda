// Stage mode's rules, run on the services against the local database (docs/07 step 4, docs/03 status
// machines): one live show, the queue the artist orders, Next/Skip in one transaction, accept first
// and pay after, the end of the show, ownership of every id, and the public payload.
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { createDb } from "../../db/client";
import { broadcastLiveState, performanceTopic } from "../../server/realtime/broadcast";
import { NotFoundError, type ArtistActor } from "../../server/services/actor";
import { FormError } from "../../server/services/forms";
import { getPublicLiveState } from "../../server/services/live-state";
import * as stage from "../../server/services/stage";
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { insertRequest, insertSongs, insertTip } from "../helpers/listener-rows";

const MARKER = `e2e-stage-lyrics-${Date.now()}`;
const TITLES = ["Alpha", "Bravo", "Charlie", "Delta"];

let sql: postgres.Sql;
let handle: ReturnType<typeof createDb>;
let owner: TestArtist;
let intruder: TestArtist;
let songs: string[];
let showId: string;

const actorOf = (a: TestArtist): ArtistActor => ({ accountId: a.accountId, artistId: a.artistId, role: "artist", modules: { live: true }, locale: null, theme: "system" });
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const queueTitles = (state: stage.StageState | null) => state!.queue.map((q) => q.title);

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  handle = createDb(env.databaseUrl, { max: 2 });
  owner = await createTestArtist(sql, "stage");
  intruder = await createTestArtist(sql, "stage-intruder");
  songs = await insertSongs(sql, owner.artistId, TITLES, (title) => `[Am] ${title} words ${MARKER}`);
});

test.afterAll(async () => {
  for (const a of [owner, intruder]) if (a) await deleteTestArtist(sql, a);
  await handle?.close();
  await sql?.end();
});

test("a show starts with the repertoire as its queue, and only one show is live", async () => {
  const db = handle.db;
  const me = actorOf(owner);
  showId = await stage.startShow(db, me, form({ payoutMode: "artist_direct" }), new Date());
  const state = await stage.getStage(db, me);
  expect(state!.show.id).toBe(showId);
  expect(state!.current).toBeNull();
  expect(queueTitles(state)).toEqual(TITLES);
  await expect(stage.startShow(db, me, form({ payoutMode: "artist_direct" }), new Date())).rejects.toMatchObject({ field: "alreadyLive" });
  // "Through the venue" needs a venue.
  await expect(stage.setPayoutMode(db, me, showId, form({ payoutMode: "via_venue" }))).rejects.toBeInstanceOf(FormError);
});

test("Next starts the first song, then plays through; Skip marks it skipped", async () => {
  const db = handle.db;
  const me = actorOf(owner);
  await stage.advance(db, me, showId, "next", new Date());
  let state = await stage.getStage(db, me);
  expect(state!.current).toMatchObject({ title: "Alpha", lyricsChords: `[Am] Alpha words ${MARKER}` });
  expect(state!.current!.startedAt).not.toBeNull();

  await stage.advance(db, me, showId, "next", new Date());
  state = await stage.getStage(db, me);
  expect(state!.current!.title).toBe("Bravo");
  await stage.advance(db, me, showId, "skip", new Date());
  const rows = await sql`select s.title, q.state from queue_item q join song s on s.id = q.song_id where q.performance_id = ${showId} order by q.position`;
  expect(rows.map((r) => [r.title, r.state])).toEqual([
    ["Alpha", "played"],
    ["Bravo", "skipped"],
    ["Charlie", "playing"],
    ["Delta", "queued"],
  ]);
  const [show] = await sql`select current_song_id from performance where id = ${showId}`;
  expect(show!.current_song_id).toBe(songs[2]);
});

test("the artist reorders, takes out and puts back songs", async () => {
  const db = handle.db;
  const me = actorOf(owner);
  await stage.addToQueue(db, me, showId, songs[0]!);
  let state = await stage.getStage(db, me);
  expect(queueTitles(state)).toEqual(["Delta", "Alpha"]);
  // Adding a song already waiting does nothing.
  await stage.addToQueue(db, me, showId, songs[0]!);
  const alpha = state!.queue.find((q) => q.title === "Alpha")!;
  await stage.moveQueueItem(db, me, alpha.itemId, "up");
  expect(queueTitles(await stage.getStage(db, me))).toEqual(["Alpha", "Delta"]);
  await stage.moveQueueItem(db, me, alpha.itemId, "down");
  await stage.moveQueueItem(db, me, alpha.itemId, "next");
  expect(queueTitles(await stage.getStage(db, me))).toEqual(["Alpha", "Delta"]);
  await stage.removeQueueItem(db, me, alpha.itemId);
  state = await stage.getStage(db, me);
  expect(queueTitles(state)).toEqual(["Delta"]);
  expect(state!.others.map((s) => s.title)).toEqual(["Alpha", "Bravo"]);
});

test("a request is accepted before anyone pays, joins the queue, and is played once paid", async () => {
  const db = handle.db;
  const me = actorOf(owner);
  const requestId = await insertRequest(sql, showId, songs[1]!, { comment: "for Maria" });
  let state = await stage.getStage(db, me);
  expect(state!.feed.requests).toEqual([expect.objectContaining({ id: requestId, title: "Bravo", status: "pending", comment: "for Maria" })]);

  await stage.acceptRequest(db, me, requestId);
  state = await stage.getStage(db, me);
  expect(state!.queue.at(-1)).toMatchObject({ title: "Bravo", origin: "request" });
  // A second tap on a slow network is refused, not applied twice.
  await expect(stage.acceptRequest(db, me, requestId)).rejects.toThrow();

  await sql`update song_request set status = 'paid_claimed' where id = ${requestId}`;
  await stage.confirmRequestPayment(db, me, requestId);
  // Delta, then the request.
  await stage.advance(db, me, showId, "next", new Date());
  await stage.advance(db, me, showId, "next", new Date());
  await stage.advance(db, me, showId, "next", new Date());
  const [request] = await sql`select status from song_request where id = ${requestId}`;
  expect(request!.status).toBe("played");
});

test("a declined request never asks for money; tip claims are confirmed or rejected", async () => {
  const db = handle.db;
  const me = actorOf(owner);
  const requestId = await insertRequest(sql, showId, songs[3]!);
  await stage.declineRequest(db, me, requestId);
  expect((await sql`select status from song_request where id = ${requestId}`)[0]!.status).toBe("declined");

  const kept = await insertTip(sql, owner.artistId, showId, { comment: "great set" });
  const fake = await insertTip(sql, owner.artistId, showId);
  expect((await stage.getStage(db, me))!.feed.tips.map((t) => t.id).sort()).toEqual([kept, fake].sort());
  await stage.confirmTip(db, me, kept);
  await stage.rejectTip(db, me, fake);
  const tips = await sql`select id, status, confirmed_by_account_id from tip where id = any(${[kept, fake]}::uuid[])`;
  expect(Object.fromEntries(tips.map((t) => [t.id, [t.status, t.confirmed_by_account_id]]))).toEqual({
    [kept]: ["confirmed", owner.accountId],
    [fake]: ["rejected", owner.accountId],
  });
  expect((await stage.getStage(db, me))!.feed.tips).toEqual([]);
});

test("every id-taking operation refuses another artist", async () => {
  const db = handle.db;
  const them = actorOf(intruder);
  await stage.addToQueue(db, actorOf(owner), showId, songs[0]!);
  const itemId = (await stage.getStage(db, actorOf(owner)))!.queue[0]!.itemId;
  const requestId = await insertRequest(sql, showId, songs[0]!);
  const tipId = await insertTip(sql, owner.artistId, showId);
  const [review] = await sql`insert into review (artist_id, performance_id, rating, author_kind, device_hash) values (${owner.artistId}, ${showId}, 5, 'listener', 'e2e-review') returning id`;

  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["advance", () => stage.advance(db, them, showId, "next", new Date())],
    ["setPayoutMode", () => stage.setPayoutMode(db, them, showId, form({ payoutMode: "artist_direct" }))],
    ["moveQueueItem", () => stage.moveQueueItem(db, them, itemId, "up")],
    ["removeQueueItem", () => stage.removeQueueItem(db, them, itemId)],
    ["addToQueue", () => stage.addToQueue(db, them, showId, songs[0]!)],
    ["acceptRequest", () => stage.acceptRequest(db, them, requestId)],
    ["declineRequest", () => stage.declineRequest(db, them, requestId)],
    ["confirmRequestPayment", () => stage.confirmRequestPayment(db, them, requestId)],
    ["confirmTip", () => stage.confirmTip(db, them, tipId)],
    ["rejectTip", () => stage.rejectTip(db, them, tipId)],
    ["hideReview", () => stage.hideReview(db, them, review!.id)],
    ["endShow", () => stage.endShow(db, them, showId, new Date())],
    ["malformed id", () => stage.acceptRequest(db, them, "not-a-uuid")],
  ];
  for (const [name, attempt] of attempts) await expect(attempt(), name).rejects.toBeInstanceOf(NotFoundError);
  expect(await stage.getStage(db, them)).toBeNull();
  expect((await sql`select status from song_request where id = ${requestId}`)[0]!.status).toBe("pending");
  expect((await sql`select status from tip where id = ${tipId}`)[0]!.status).toBe("claimed");

  await stage.hideReview(db, actorOf(owner), review!.id);
  expect((await sql`select hidden from review where id = ${review!.id}`)[0]!.hidden).toBe(true);
});

test("the public payload comes from the public views and never carries lyrics", async () => {
  const db = handle.db;
  const anon = createClient(env.supabaseUrl, env.anonKey);
  const received = new Promise<Record<string, unknown>>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no broadcast within 5 s")), 5000);
    const channel = anon.channel(performanceTopic(showId));
    channel
      .on("broadcast", { event: "state" }, (message) => {
        clearTimeout(timer);
        resolve(message.payload as Record<string, unknown>);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void broadcastLiveState(db, showId);
      });
  });
  const payload = await received;
  await anon.removeAllChannels();
  const direct = await getPublicLiveState(db, showId);
  expect(payload).toEqual(JSON.parse(JSON.stringify(direct)));
  expect(payload).toMatchObject({ performanceId: showId, status: "live" });
  expect(JSON.stringify(payload)).not.toContain(MARKER);
  expect(JSON.stringify(payload)).not.toMatch(/lyrics/i);
});

test("ending the show settles what was left: pending declined, accepted not played", async () => {
  const db = handle.db;
  const me = actorOf(owner);
  const pending = (await sql`select id from song_request where performance_id = ${showId} and status = 'pending'`).map((r) => r.id as string);
  const accepted = await insertRequest(sql, showId, songs[2]!, { status: "accepted" });
  await stage.endShow(db, me, showId, new Date());
  const [show] = await sql`select status, ends_at, current_song_id from performance where id = ${showId}`;
  expect(show!.status).toBe("ended");
  expect(show!.ends_at).not.toBeNull();
  expect(show!.current_song_id).toBeNull();
  const statuses = await sql`select id, status from song_request where id = any(${[...pending, accepted]}::uuid[])`;
  for (const row of statuses) expect(row.status).toBe(row.id === accepted ? "not_played" : "declined");
  expect(await stage.getStage(db, me)).toBeNull();
  expect((await getPublicLiveState(db, showId))!).toMatchObject({ status: "ended", current: null, queue: [] });
  await expect(stage.advance(db, me, showId, "next", new Date())).rejects.toMatchObject({ field: "notLive" });
});
