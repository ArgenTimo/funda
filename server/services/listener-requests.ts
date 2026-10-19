import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { queueItem, review, song, songRequest } from "@/db/schema";
import { isCurrency, type CurrencyCode } from "@/lib/domain/currency";
import { convertMinor, MAX_TIP_USD } from "@/lib/domain/fx";
import { meetsMinimum } from "@/lib/domain/request-minimum";
import { songRequestMachine, type SongRequestStatus } from "@/lib/domain/song-request";
import { hasModule } from "@/lib/modules";
import { PublicActionError } from "@/lib/public-action";
import { getRates } from "./fx";
import { getPublicArtist, type PublicPayoutMethod } from "./listener";

// Song requests and reviews from the live page (docs/01, docs/05 "Paid song request"): accept first,
// pay after. The listener's device keeps the request id and a random status token; the database keeps
// only the token's hash.

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function sameHash(a: string, b: string) {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

async function liveShowOf(db: Db, performanceId: string) {
  const [row] = await db.execute<{ id: string; artist_id: string; payout_mode: string; payout_venue_id: string | null; slug: string }>(sql`
    select p.id, p.artist_id, p.payout_mode, p.payout_venue_id, a.slug from public_performance p join public_artist a on a.id = p.artist_id
    where p.id = ${performanceId} and p.status = 'live'`);
  return row ?? null;
}

async function methodsOf(db: Db, show: { artist_id: string; payout_mode: string; payout_venue_id: string | null }): Promise<PublicPayoutMethod[]> {
  const viaVenue = show.payout_mode === "via_venue" && show.payout_venue_id;
  const rows = await db.execute<{ id: string; type: PublicPayoutMethod["type"]; label: string; value: string; currency: string; holder_name: string | null }>(
    viaVenue
      ? sql`select id, type, label, value, currency, holder_name from public_payout_methods where owner_kind = 'venue' and owner_id = ${show.payout_venue_id} order by sort`
      : sql`select id, type, label, value, currency, holder_name from public_payout_methods where owner_kind = 'artist' and owner_id = ${show.artist_id} order by sort`,
  );
  return [...rows].map((r) => ({ id: r.id, type: r.type, label: r.label, value: r.value, currency: r.currency, holderName: r.holder_name, throughVenue: Boolean(viaVenue) }));
}

export const requestInput = z
  .object({
    songId: z.string().uuid(),
    amount: z.number().int().min(0).max(1_000_000_000_00),
    currency: z.string().refine(isCurrency),
    comment: z.string().trim().max(200).optional(),
    contact: z.string().trim().max(120).optional(),
  })
  .strict();

/** A request waits for the artist (`pending`); nothing asks for money until it is accepted. */
export async function createRequest(db: Db, performanceId: string, input: z.infer<typeof requestInput>, deviceHash: string, now: Date) {
  const show = await liveShowOf(db, performanceId);
  if (!show) throw new PublicActionError(404, "not_found");
  const artist = await getPublicArtist(db, show.slug);
  if (!artist || !hasModule(artist, "live") || !hasModule(artist, "requests")) throw new PublicActionError(404, "not_found");
  const [song] = await db.execute<{ id: string; min_request_amount_usd: number | null }>(
    sql`select id, min_request_amount_usd from public_song where id = ${input.songId} and artist_id = ${show.artist_id} and requestable`,
  );
  if (!song) throw new PublicActionError(404, "not_requestable");

  const methods = await methodsOf(db, show);
  // No payout details: only requests without money (docs/08).
  if (input.amount > 0 && methods.length === 0) throw new PublicActionError(409, "no_payout");
  const currency = input.currency as CurrencyCode;
  const local = (methods.find((m) => isCurrency(m.currency))?.currency ?? currency) as CurrencyCode;
  const table = await getRates(db, now);
  const amountUsd = convertMinor(input.amount, currency, "USD", table.rates);
  const amountLocal = convertMinor(input.amount, currency, local, table.rates);
  if (amountUsd === null || amountLocal === null) throw new PublicActionError(503, "fx_unavailable");
  if (amountUsd > MAX_TIP_USD) throw new PublicActionError(400, "too_much");
  if (!meetsMinimum(amountUsd, song.min_request_amount_usd === null ? null : Number(song.min_request_amount_usd))) throw new PublicActionError(400, "below_minimum");

  const token = randomBytes(24).toString("base64url");
  const [row] = await db
    .insert(songRequest)
    .values({
      performanceId,
      songId: input.songId,
      amount: input.amount,
      currency,
      amountUsd,
      amountLocal,
      localCurrency: local,
      fxFetchedAt: table.fetchedAt,
      comment: input.comment || null,
      contact: input.contact || null,
      deviceHash,
      statusTokenHash: hashToken(token),
    })
    .returning({ id: songRequest.id });
  return { requestId: row!.id, token };
}

async function ownRequest(db: Db, requestId: string, token: string) {
  if (!z.string().uuid().safeParse(requestId).success || token.length < 20 || token.length > 100) return null;
  const [row] = await db
    .select({
      id: songRequest.id,
      status: songRequest.status,
      hash: songRequest.statusTokenHash,
      performanceId: songRequest.performanceId,
      amount: songRequest.amount,
      currency: songRequest.currency,
      title: song.title,
    })
    .from(songRequest)
    .innerJoin(song, eq(song.id, songRequest.songId))
    .where(eq(songRequest.id, requestId));
  if (!row || !sameHash(row.hash, hashToken(token))) return null;
  return row;
}

export type RequestStatus = {
  status: SongRequestStatus;
  title: string;
  /** Place in the queue: 1 = next, 0 = playing now, -1 = not waiting in the queue. */
  position: number;
  amount: number;
  currency: string;
  /** Shown only once accepted and when there is something to pay. */
  payoutMethods: PublicPayoutMethod[];
};

/** What the listener's device may know about its own request, and nothing else. */
export async function getRequestStatus(db: Db, requestId: string, token: string): Promise<RequestStatus | null> {
  const row = await ownRequest(db, requestId, token);
  if (!row) return null;
  /** 1 = next, 0 = playing now, -1 = not waiting in the queue (played, taken out, or not queued yet). */
  let position = -1;
  const [item] = await db
    .select({ position: queueItem.position, state: queueItem.state })
    .from(queueItem)
    .where(and(eq(queueItem.requestId, row.id), eq(queueItem.performanceId, row.performanceId)));
  if (item?.state === "playing") position = 0;
  else if (item?.state === "queued") {
    const ahead = await db
      .select({ id: queueItem.id })
      .from(queueItem)
      .where(and(eq(queueItem.performanceId, row.performanceId), eq(queueItem.state, "queued"), sql`${queueItem.position} < ${item.position}`))
      .orderBy(asc(queueItem.position));
    position = ahead.length + 1;
  }
  let payoutMethods: PublicPayoutMethod[] = [];
  if (row.status === "accepted" && row.amount > 0) {
    const [show] = await db.execute<{ artist_id: string; payout_mode: string; payout_venue_id: string | null }>(
      sql`select artist_id, payout_mode, payout_venue_id from public_performance where id = ${row.performanceId}`,
    );
    if (show) payoutMethods = await methodsOf(db, show);
  }
  return { status: row.status, title: row.title, position, amount: row.amount, currency: row.currency, payoutMethods };
}

/** "I sent it" for an accepted request. Repeating it is harmless. */
export async function claimRequestPaid(db: Db, requestId: string, token: string) {
  const row = await ownRequest(db, requestId, token);
  if (!row) throw new PublicActionError(404, "not_found");
  if (row.status === "paid_claimed" || row.status === "paid_confirmed" || row.status === "played") return { status: row.status };
  if (!songRequestMachine.canTransition(row.status, "paid_claimed") || row.amount === 0) throw new PublicActionError(409, "not_accepted");
  const moved = await db
    .update(songRequest)
    .set({ status: "paid_claimed" })
    .where(and(eq(songRequest.id, row.id), eq(songRequest.status, row.status)))
    .returning({ status: songRequest.status });
  // Taken out or declined at the same moment: say what is true now.
  if (moved.length === 0) throw new PublicActionError(409, "not_accepted");
  return { status: "paid_claimed" as const };
}

/** Reviews are accepted during the show and for 12 hours after it ends (docs/01). */
export const REVIEW_WINDOW_MS = 12 * 60 * 60 * 1000;

export const reviewInput = z
  .object({
    performanceId: z.string().uuid(),
    rating: z.number().int().min(1).max(5),
    text: z.string().trim().max(1000).optional(),
  })
  .strict();

export async function reviewableShow(db: Db, artistId: string, now: Date): Promise<string | null> {
  const since = new Date(now.getTime() - REVIEW_WINDOW_MS).toISOString();
  const [row] = await db.execute<{ id: string }>(sql`
    select id from public_performance where artist_id = ${artistId}
      and (status = 'live' or (status = 'ended' and ends_at >= ${since}))
    order by starts_at desc limit 1`);
  return row?.id ?? null;
}

export async function createReview(db: Db, input: z.infer<typeof reviewInput>, deviceHash: string, now: Date) {
  const [show] = await db.execute<{ artist_id: string; status: string; ends_at: Date | null; live_on: boolean | null }>(sql`
    select p.artist_id, p.status, p.ends_at, (a.modules ->> 'live')::boolean as live_on
    from public_performance p join public_artist a on a.id = p.artist_id where p.id = ${input.performanceId}`);
  if (!show || !show.live_on) throw new PublicActionError(404, "not_found");
  const open = show.status === "live" || (show.status === "ended" && show.ends_at !== null && now.getTime() - new Date(show.ends_at).getTime() <= REVIEW_WINDOW_MS);
  if (!open) throw new PublicActionError(409, "window_closed");
  const inserted = await db
    .insert(review)
    .values({ artistId: show.artist_id, performanceId: input.performanceId, rating: input.rating, text: input.text || null, authorKind: "listener", deviceHash })
    .onConflictDoNothing()
    .returning({ id: review.id });
  if (inserted.length === 0) throw new PublicActionError(409, "already_reviewed");
  return { ok: true };
}
