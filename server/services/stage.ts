import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { performance, queueItem, review, song, songRequest, tip, venue, vote } from "@/db/schema";
import { performanceMachine } from "@/lib/domain/performance";
import { nextPosition, planAdvance, planMove, planPlayNext, type QueueState } from "@/lib/domain/queue";
import { songRequestMachine, type SongRequestStatus } from "@/lib/domain/song-request";
import { tipMachine } from "@/lib/domain/tip";
import { NotFoundError, type ArtistActor } from "./actor";
import { FormError, parseForm, uuid } from "./forms";

// Stage mode (docs/01, docs/04): one live show at a time, a queue the artist orders, Next/Skip, and
// the feed of requests, tip claims and reviews. Every operation checks that the show, the queue item,
// the request or the tip belongs to the signed-in artist. Lyrics leave this module only in
// `getStage`, which serves the artist's own stage screen.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Scheduled shows that can be started now: from 12 hours ago to 24 hours ahead. */
const START_WINDOW_BEFORE_MS = 12 * 60 * 60 * 1000;
const START_WINDOW_AFTER_MS = 24 * 60 * 60 * 1000;

export async function getStageHome(db: Db, actor: ArtistActor, now: Date) {
  const startable = await db
    .select({ id: performance.id, startsAt: performance.startsAt, venueId: performance.venueId, venueName: venue.name })
    .from(performance)
    .leftJoin(venue, eq(venue.id, performance.venueId))
    .where(
      and(
        eq(performance.artistId, actor.artistId),
        eq(performance.status, "scheduled"),
        gte(performance.startsAt, new Date(now.getTime() - START_WINDOW_BEFORE_MS)),
        lte(performance.startsAt, new Date(now.getTime() + START_WINDOW_AFTER_MS)),
      ),
    )
    .orderBy(asc(performance.startsAt));
  return { startable };
}

/** The artist's live show, if any (the database allows one per artist). */
export async function liveShowId(db: Db | Tx, actor: ArtistActor): Promise<string | null> {
  const [row] = await db
    .select({ id: performance.id })
    .from(performance)
    .where(and(eq(performance.artistId, actor.artistId), eq(performance.status, "live")));
  return row?.id ?? null;
}

const payoutSchema = z.object({
  payoutMode: z.enum(["artist_direct", "via_venue"]),
  payoutVenueId: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v))
    .refine((v) => v === null || uuid.safeParse(v).success, "venue"),
});

async function parsePayout(db: Db | Tx, form: FormData) {
  const input = parseForm(payoutSchema, form);
  if (input.payoutMode === "artist_direct") return { payoutMode: input.payoutMode, payoutVenueId: null };
  if (!input.payoutVenueId) throw new FormError("payoutVenueId");
  const [known] = await db.select({ id: venue.id }).from(venue).where(eq(venue.id, input.payoutVenueId));
  if (!known) throw new FormError("payoutVenueId");
  return input;
}

const startSchema = z.object({
  performanceId: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v)),
  venueId: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v))
    .refine((v) => v === null || uuid.safeParse(v).success, "venue"),
});

/**
 * Start a scheduled show, or a show right now when no id is given. The queue starts as the
 * repertoire in its own order; the artist reorders from there. Returns the show id.
 */
export async function startShow(db: Db, actor: ArtistActor, form: FormData, now: Date): Promise<string> {
  const input = parseForm(startSchema, form);
  return db.transaction(async (tx) => {
    if (await liveShowId(tx, actor)) throw new FormError("alreadyLive");
    const payout = await parsePayout(tx, form);
    let id: string;
    if (input.performanceId) {
      if (!uuid.safeParse(input.performanceId).success) throw new NotFoundError("show");
      const [show] = await tx
        .select({ id: performance.id, status: performance.status, startsAt: performance.startsAt })
        .from(performance)
        .where(and(eq(performance.id, input.performanceId), eq(performance.artistId, actor.artistId)));
      if (!show) throw new NotFoundError("show");
      const to = performanceMachine.transition(show.status, "live");
      const started = await tx
        .update(performance)
        .set({ status: to, ...payout, startsAt: show.startsAt > now ? now : show.startsAt })
        .where(and(eq(performance.id, show.id), eq(performance.status, show.status)))
        .returning({ id: performance.id });
      if (started.length === 0) throw new FormError("status");
      id = show.id;
    } else {
      if (input.venueId) {
        const [known] = await tx.select({ id: venue.id }).from(venue).where(eq(venue.id, input.venueId));
        if (!known) throw new FormError("venueId");
      }
      const [created] = await tx
        .insert(performance)
        .values({ artistId: actor.artistId, venueId: input.venueId, startsAt: now, status: "live", source: "manual", ...payout })
        .returning({ id: performance.id });
      id = created!.id;
    }
    const songs = await tx
      .select({ id: song.id })
      .from(song)
      .where(and(eq(song.artistId, actor.artistId), isNull(song.archivedAt)))
      .orderBy(asc(song.sort), asc(song.createdAt));
    const existing = await tx.select({ songId: queueItem.songId }).from(queueItem).where(eq(queueItem.performanceId, id));
    if (existing.length === 0 && songs.length > 0) {
      await tx.insert(queueItem).values(songs.map((s, i) => ({ performanceId: id, songId: s.id, position: i + 1, origin: "setlist" as const })));
    }
    return id;
  });
}

/** Lock the artist's live show for a change; anything else is "not found". */
async function lockLiveShow(tx: Tx, actor: ArtistActor, performanceId: string) {
  if (!uuid.safeParse(performanceId).success) throw new NotFoundError("show");
  const [show] = await tx
    .select({ id: performance.id, status: performance.status })
    .from(performance)
    .where(and(eq(performance.id, performanceId), eq(performance.artistId, actor.artistId)))
    .for("update");
  if (!show) throw new NotFoundError("show");
  if (show.status !== "live") throw new FormError("notLive");
  return show;
}

async function queueOf(tx: Tx, performanceId: string) {
  return tx
    .select({ id: queueItem.id, position: queueItem.position, state: queueItem.state, songId: queueItem.songId, requestId: queueItem.requestId })
    .from(queueItem)
    .where(eq(queueItem.performanceId, performanceId));
}

export async function setPayoutMode(db: Db, actor: ArtistActor, performanceId: string, form: FormData) {
  await db.transaction(async (tx) => {
    await lockLiveShow(tx, actor, performanceId);
    const payout = await parsePayout(tx, form);
    await tx.update(performance).set(payout).where(eq(performance.id, performanceId));
  });
}

/** Next (the song was played) or Skip; the first queued song starts, in one transaction (docs/02). */
export async function advance(db: Db, actor: ArtistActor, performanceId: string, mode: "next" | "skip", now: Date) {
  await db.transaction(async (tx) => {
    await lockLiveShow(tx, actor, performanceId);
    const items = await queueOf(tx, performanceId);
    const plan = planAdvance(items, mode);
    if (plan.finish) {
      await tx.update(queueItem).set({ state: plan.finish.state }).where(eq(queueItem.id, plan.finish.id));
      const finished = items.find((item) => item.id === plan.finish!.id);
      if (finished?.requestId && plan.finish.state === "played") await markRequestPlayed(tx, finished.requestId);
    }
    let currentSongId: string | null = null;
    if (plan.start) {
      await tx.update(queueItem).set({ state: "playing", startedAt: now }).where(eq(queueItem.id, plan.start));
      currentSongId = items.find((item) => item.id === plan.start)!.songId;
    }
    await tx.update(performance).set({ currentSongId }).where(eq(performance.id, performanceId));
  });
}

/** A paid request that was played moves to `played`; one not paid for stays where it is. */
async function markRequestPlayed(tx: Tx, requestId: string) {
  const [request] = await tx.select({ status: songRequest.status }).from(songRequest).where(eq(songRequest.id, requestId));
  if (!request || !songRequestMachine.canTransition(request.status, "played")) return;
  await tx
    .update(songRequest)
    .set({ status: "played" })
    .where(and(eq(songRequest.id, requestId), eq(songRequest.status, request.status)));
}

async function lockItem(tx: Tx, actor: ArtistActor, itemId: string) {
  if (!uuid.safeParse(itemId).success) throw new NotFoundError("queue item");
  const [item] = await tx
    .select({ id: queueItem.id, performanceId: queueItem.performanceId })
    .from(queueItem)
    .innerJoin(performance, eq(performance.id, queueItem.performanceId))
    .where(and(eq(queueItem.id, itemId), eq(performance.artistId, actor.artistId)));
  if (!item) throw new NotFoundError("queue item");
  await lockLiveShow(tx, actor, item.performanceId);
  return item;
}

export async function moveQueueItem(db: Db, actor: ArtistActor, itemId: string, direction: "up" | "down" | "next") {
  await db.transaction(async (tx) => {
    const item = await lockItem(tx, actor, itemId);
    const items = await queueOf(tx, item.performanceId);
    const plan = direction === "next" ? planPlayNext(items, itemId) : planMove(items, itemId, direction);
    for (const change of plan ?? []) await tx.update(queueItem).set({ position: change.position }).where(eq(queueItem.id, change.id));
  });
}

/** Take a song out of tonight's queue (it stays in the repertoire). */
export async function removeQueueItem(db: Db, actor: ArtistActor, itemId: string) {
  await db.transaction(async (tx) => {
    await lockItem(tx, actor, itemId);
    await tx
      .update(queueItem)
      .set({ state: "skipped" })
      .where(and(eq(queueItem.id, itemId), eq(queueItem.state, "queued")));
  });
}

/** Put a repertoire song back at the end of tonight's queue. */
export async function addToQueue(db: Db, actor: ArtistActor, performanceId: string, songId: string) {
  await db.transaction(async (tx) => {
    await lockLiveShow(tx, actor, performanceId);
    if (!uuid.safeParse(songId).success) throw new NotFoundError("song");
    const [owned] = await tx
      .select({ id: song.id })
      .from(song)
      .where(and(eq(song.id, songId), eq(song.artistId, actor.artistId), isNull(song.archivedAt)));
    if (!owned) throw new NotFoundError("song");
    const items = await queueOf(tx, performanceId);
    if (items.some((item) => item.songId === songId && (item.state === "queued" || item.state === "playing"))) return;
    await tx.insert(queueItem).values({ performanceId, songId, position: nextPosition(items), origin: "setlist" });
  });
}

async function lockRequest(tx: Tx, actor: ArtistActor, requestId: string) {
  if (!uuid.safeParse(requestId).success) throw new NotFoundError("request");
  const [request] = await tx
    .select({ id: songRequest.id, status: songRequest.status, performanceId: songRequest.performanceId, songId: songRequest.songId })
    .from(songRequest)
    .innerJoin(performance, eq(performance.id, songRequest.performanceId))
    .where(and(eq(songRequest.id, requestId), eq(performance.artistId, actor.artistId)))
    .for("update", { of: songRequest });
  if (!request) throw new NotFoundError("request");
  return request;
}

async function moveRequest(tx: Tx, request: { id: string; status: SongRequestStatus }, to: SongRequestStatus) {
  const next = songRequestMachine.transition(request.status, to);
  await tx
    .update(songRequest)
    .set({ status: next })
    .where(and(eq(songRequest.id, request.id), eq(songRequest.status, request.status)));
}

/** Accept first, pay after (docs/05): the accepted song joins the end of tonight's queue. */
export async function acceptRequest(db: Db, actor: ArtistActor, requestId: string) {
  await db.transaction(async (tx) => {
    const request = await lockRequest(tx, actor, requestId);
    await lockLiveShow(tx, actor, request.performanceId);
    await moveRequest(tx, request, "accepted");
    const items = await queueOf(tx, request.performanceId);
    await tx.insert(queueItem).values({
      performanceId: request.performanceId,
      songId: request.songId,
      position: nextPosition(items),
      origin: "request",
      requestId: request.id,
    });
  });
}

export async function declineRequest(db: Db, actor: ArtistActor, requestId: string) {
  await db.transaction(async (tx) => moveRequest(tx, await lockRequest(tx, actor, requestId), "declined"));
}

/** The listener said "I sent it"; the artist saw the money arrive. */
export async function confirmRequestPayment(db: Db, actor: ArtistActor, requestId: string) {
  await db.transaction(async (tx) => moveRequest(tx, await lockRequest(tx, actor, requestId), "paid_confirmed"));
}

/** Tips the artist may confirm: to the artist, or through a venue for the artist (docs/05). */
async function moveTip(db: Db, actor: ArtistActor, tipId: string, to: "confirmed" | "rejected") {
  if (!uuid.safeParse(tipId).success) throw new NotFoundError("tip");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: tip.id, status: tip.status })
      .from(tip)
      .where(and(eq(tip.id, tipId), eq(tip.artistId, actor.artistId), inArray(tip.receiverKind, ["artist", "venue_for_artist"])))
      .for("update");
    if (!row) throw new NotFoundError("tip");
    const next = tipMachine.transition(row.status, to);
    await tx
      .update(tip)
      .set({ status: next, confirmedByAccountId: actor.accountId })
      .where(and(eq(tip.id, tipId), eq(tip.status, row.status)));
  });
}

export const confirmTip = (db: Db, actor: ArtistActor, tipId: string) => moveTip(db, actor, tipId, "confirmed");
export const rejectTip = (db: Db, actor: ArtistActor, tipId: string) => moveTip(db, actor, tipId, "rejected");

export async function hideReview(db: Db, actor: ArtistActor, reviewId: string) {
  if (!uuid.safeParse(reviewId).success) throw new NotFoundError("review");
  const rows = await db
    .update(review)
    .set({ hidden: true })
    .where(and(eq(review.id, reviewId), eq(review.artistId, actor.artistId)))
    .returning({ id: review.id });
  if (rows.length === 0) throw new NotFoundError("review");
}

/**
 * End the show: the song playing counts as played; requests never accepted are declined, and
 * accepted ones that were not played become `not_played` (docs/03). Claims still waiting for a
 * confirmation stay in the feed.
 */
export async function endShow(db: Db, actor: ArtistActor, performanceId: string, now: Date) {
  await db.transaction(async (tx) => {
    const show = await lockLiveShow(tx, actor, performanceId);
    const items = await queueOf(tx, performanceId);
    const current = items.find((item) => item.state === "playing");
    if (current) {
      await tx.update(queueItem).set({ state: "played" }).where(eq(queueItem.id, current.id));
      if (current.requestId) await markRequestPlayed(tx, current.requestId);
    }
    const open = await tx
      .select({ id: songRequest.id, status: songRequest.status })
      .from(songRequest)
      .where(and(eq(songRequest.performanceId, performanceId), inArray(songRequest.status, ["pending", "accepted", "paid_confirmed"])));
    for (const request of open) await moveRequest(tx, request, request.status === "pending" ? "declined" : "not_played");
    await tx
      .update(performance)
      .set({ status: performanceMachine.transition(show.status, "ended"), endsAt: now, currentSongId: null })
      .where(and(eq(performance.id, performanceId), eq(performance.status, show.status)));
  });
}

export type StageQueueItem = {
  itemId: string;
  songId: string;
  title: string;
  originalArtist: string | null;
  key: string | null;
  durationSec: number | null;
  origin: "setlist" | "vote" | "request";
  votes: number;
};

export type StageState = {
  show: { id: string; startsAt: string; venueName: string | null; payoutMode: "artist_direct" | "via_venue"; payoutVenueId: string | null };
  current: (StageQueueItem & { lyricsChords: string | null; startedAt: string | null }) | null;
  queue: StageQueueItem[];
  /** Repertoire songs not in tonight's queue, so the artist can put one back. */
  others: Array<{ songId: string; title: string; votes: number }>;
  feed: {
    requests: Array<{
      id: string;
      title: string;
      status: SongRequestStatus;
      amount: number;
      currency: string;
      comment: string | null;
      contact: string | null;
      createdAt: string;
    }>;
    tips: Array<{ id: string; amount: number; currency: string; comment: string | null; contact: string | null; createdAt: string }>;
    reviews: Array<{ id: string; rating: number; text: string | null; createdAt: string }>;
  };
};

/** Everything the stage screen shows for the artist's live show, or null when nothing is live. */
export async function getStage(db: Db, actor: ArtistActor): Promise<StageState | null> {
  const [show] = await db
    .select({
      id: performance.id,
      startsAt: performance.startsAt,
      venueName: venue.name,
      payoutMode: performance.payoutMode,
      payoutVenueId: performance.payoutVenueId,
    })
    .from(performance)
    .leftJoin(venue, eq(venue.id, performance.venueId))
    .where(and(eq(performance.artistId, actor.artistId), eq(performance.status, "live")));
  if (!show) return null;

  const [items, votes, repertoire, feed] = await Promise.all([
    db
      .select({
        itemId: queueItem.id,
        songId: queueItem.songId,
        state: queueItem.state,
        position: queueItem.position,
        origin: queueItem.origin,
        startedAt: queueItem.startedAt,
        title: song.title,
        originalArtist: song.originalArtist,
        key: song.key,
        durationSec: song.durationSec,
      })
      .from(queueItem)
      .innerJoin(song, eq(song.id, queueItem.songId))
      .where(and(eq(queueItem.performanceId, show.id), inArray(queueItem.state, ["queued", "playing"] satisfies QueueState[])))
      .orderBy(asc(queueItem.position)),
    db
      .select({ songId: vote.songId, count: sql<number>`count(*)::int` })
      .from(vote)
      .where(eq(vote.performanceId, show.id))
      .groupBy(vote.songId),
    db
      .select({ songId: song.id, title: song.title })
      .from(song)
      .where(and(eq(song.artistId, actor.artistId), isNull(song.archivedAt)))
      .orderBy(asc(song.sort), asc(song.createdAt)),
    getFeed(db, actor, show.id),
  ]);

  const votesOf = new Map(votes.map((v) => [v.songId, v.count]));
  const toItem = (item: (typeof items)[number]): StageQueueItem => ({
    itemId: item.itemId,
    songId: item.songId,
    title: item.title,
    originalArtist: item.originalArtist,
    key: item.key,
    durationSec: item.durationSec,
    origin: item.origin,
    votes: votesOf.get(item.songId) ?? 0,
  });
  const playingItem = items.find((item) => item.state === "playing");
  let current: StageState["current"] = null;
  if (playingItem) {
    const [lyrics] = await db
      .select({ lyricsChords: song.lyricsChords })
      .from(song)
      .where(and(eq(song.id, playingItem.songId), eq(song.artistId, actor.artistId)));
    current = { ...toItem(playingItem), lyricsChords: lyrics?.lyricsChords ?? null, startedAt: playingItem.startedAt?.toISOString() ?? null };
  }
  const inQueue = new Set(items.map((item) => item.songId));

  return {
    show: { ...show, startsAt: show.startsAt.toISOString() },
    current,
    queue: items.filter((item) => item.state === "queued").map(toItem),
    others: repertoire.filter((s) => !inQueue.has(s.songId)).map((s) => ({ ...s, votes: votesOf.get(s.songId) ?? 0 })),
    feed,
  };
}

/** Requests of tonight's show that wait for the artist, payment claims and tip claims from any show. */
async function getFeed(db: Db, actor: ArtistActor, showId: string): Promise<StageState["feed"]> {
  const [requests, tips, reviews] = await Promise.all([
    db
      .select({
        id: songRequest.id,
        title: song.title,
        status: songRequest.status,
        amount: songRequest.amount,
        currency: songRequest.currency,
        comment: songRequest.comment,
        contact: songRequest.contact,
        createdAt: songRequest.createdAt,
      })
      .from(songRequest)
      .innerJoin(performance, eq(performance.id, songRequest.performanceId))
      .innerJoin(song, eq(song.id, songRequest.songId))
      .where(
        and(
          eq(performance.artistId, actor.artistId),
          or(
            and(eq(songRequest.performanceId, showId), inArray(songRequest.status, ["pending", "accepted", "paid_claimed"])),
            eq(songRequest.status, "paid_claimed"),
          ),
        ),
      )
      .orderBy(asc(songRequest.createdAt)),
    db
      .select({ id: tip.id, amount: tip.amount, currency: tip.currency, comment: tip.comment, contact: tip.contact, createdAt: tip.createdAt })
      .from(tip)
      .where(and(eq(tip.artistId, actor.artistId), eq(tip.status, "claimed"), inArray(tip.receiverKind, ["artist", "venue_for_artist"])))
      .orderBy(asc(tip.createdAt)),
    db
      .select({ id: review.id, rating: review.rating, text: review.text, createdAt: review.createdAt })
      .from(review)
      .where(and(eq(review.artistId, actor.artistId), eq(review.performanceId, showId), eq(review.hidden, false)))
      .orderBy(desc(review.createdAt))
      .limit(20),
  ]);
  const iso = <T extends { createdAt: Date }>(row: T) => ({ ...row, createdAt: row.createdAt.toISOString() });
  return { requests: requests.map(iso), tips: tips.map(iso), reviews: reviews.map(iso) };
}
