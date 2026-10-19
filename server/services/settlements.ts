import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { artist, performance, settlement, song, songRequest, tip, venue } from "@/db/schema";
import { settlementMachine, type SettlementStatus } from "@/lib/domain/settlement-status";
import { NotFoundError, type ArtistActor, type VenueActor } from "./actor";
import { FormError, parseForm, requiredText, uuid } from "./forms";
import { confirmRequestPaid, ledgerOf, lockShow, moveTip, syncSettlements, type Tx } from "./money-moves";

// Settlements for via_venue shows (docs/05 "Venue payout mode and settlement"): the venue received the
// listeners' money for the artist and pays it out in cash. The venue marks it paid out; the artist
// confirms or disputes with a note. Both sides read the same ledger. Every call checks that the
// settlement, the tip or the request belongs to the signed-in artist or to the signed-in venue.

const SHOWN = 50;

export type SettlementView = {
  id: string;
  status: SettlementStatus;
  currency: string;
  total: number;
  note: string | null;
  paidOutAt: Date | null;
  artistConfirmedAt: Date | null;
  show: { startsAt: Date; endsAt: Date | null };
  artistName: string;
  venueName: string;
  ledger: Array<{ id: string; kind: "tip" | "request"; at: Date; amount: number; currency: string; amountLocal: number }>;
};

async function settlementsWhere(db: Db, where: ReturnType<typeof eq>): Promise<SettlementView[]> {
  const rows = await db
    .select({
      id: settlement.id,
      performanceId: settlement.performanceId,
      venueId: settlement.venueId,
      status: settlement.status,
      currency: settlement.currency,
      total: settlement.totalLocal,
      note: settlement.note,
      paidOutAt: settlement.paidOutAt,
      artistConfirmedAt: settlement.artistConfirmedAt,
      startsAt: performance.startsAt,
      endsAt: performance.endsAt,
      artistName: artist.displayName,
      venueName: venue.name,
    })
    .from(settlement)
    .innerJoin(performance, eq(performance.id, settlement.performanceId))
    .innerJoin(artist, eq(artist.id, settlement.artistId))
    .innerJoin(venue, eq(venue.id, settlement.venueId))
    .where(where)
    // What still needs someone first, then the newest shows.
    .orderBy(sql`case when ${settlement.status} = 'confirmed' then 1 else 0 end`, desc(performance.startsAt), settlement.currency)
    .limit(SHOWN);
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      status: row.status,
      currency: row.currency,
      total: row.total,
      note: row.note,
      paidOutAt: row.paidOutAt,
      artistConfirmedAt: row.artistConfirmedAt,
      show: { startsAt: row.startsAt, endsAt: row.endsAt },
      artistName: row.artistName,
      venueName: row.venueName,
      ledger: (await ledgerOf(db, row.performanceId, row.venueId))
        .filter((entry) => entry.localCurrency === row.currency)
        .map((entry) => ({ id: entry.id, kind: entry.kind, at: entry.at, amount: entry.amount, currency: entry.currency, amountLocal: entry.amountLocal })),
    })),
  );
}

export const listArtistSettlements = (db: Db, actor: ArtistActor) => settlementsWhere(db, eq(settlement.artistId, actor.artistId));

export const listVenueSettlements = (db: Db, actor: VenueActor) => settlementsWhere(db, eq(settlement.venueId, actor.venueId));

async function lockSettlement(tx: Tx, id: string, owner: ReturnType<typeof eq>) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("settlement");
  // The show first, as every money write of a show does (money-moves `lockShow`).
  const [found] = await tx.select({ performanceId: settlement.performanceId }).from(settlement).where(and(eq(settlement.id, id), owner));
  if (!found) throw new NotFoundError("settlement");
  await lockShow(tx, found.performanceId);
  const [row] = await tx
    .select({ id: settlement.id, status: settlement.status, performanceId: settlement.performanceId, currency: settlement.currency })
    .from(settlement)
    .where(and(eq(settlement.id, id), owner))
    .for("update");
  if (!row) throw new NotFoundError("settlement");
  return row;
}

/** The artist got the cash: the settlement is closed. */
export async function confirmSettlement(db: Db, actor: ArtistActor, id: string) {
  await db.transaction(async (tx) => {
    const row = await lockSettlement(tx, id, eq(settlement.artistId, actor.artistId));
    if (row.status === "confirmed") return;
    await tx
      .update(settlement)
      .set({ status: settlementMachine.transition(row.status, "confirmed"), artistConfirmedAt: sql`now()` })
      .where(and(eq(settlement.id, id), eq(settlement.status, row.status)));
  });
}

const disputeSchema = z.object({ disputeNote: requiredText(500) });

/** The artist did not get what the ledger says; the note tells the venue why. */
export async function disputeSettlement(db: Db, actor: ArtistActor, id: string, form: FormData) {
  const { disputeNote: note } = parseForm(disputeSchema, form);
  await db.transaction(async (tx) => {
    const row = await lockSettlement(tx, id, eq(settlement.artistId, actor.artistId));
    // A second tap only updates the note.
    if (row.status === "disputed") {
      await tx.update(settlement).set({ note }).where(eq(settlement.id, id));
      return;
    }
    await tx
      .update(settlement)
      .set({ status: settlementMachine.transition(row.status, "disputed"), note })
      .where(and(eq(settlement.id, id), eq(settlement.status, row.status)));
  });
}

/** Money claims at a show still waiting for someone to check the account (a message of 0 is not one). */
async function pendingAtShow(tx: Tx | Db, performanceId: string, venueId: string): Promise<number> {
  const [row] = await tx.execute<{ n: number }>(sql`
    select (select count(*) from tip where performance_id = ${performanceId} and receiver_kind = 'venue_for_artist' and venue_id = ${venueId} and status = 'claimed' and amount > 0)::int
         + (select count(*) from song_request where performance_id = ${performanceId} and status = 'paid_claimed')::int as n`);
  return row?.n ?? 0;
}

/**
 * The venue handed the cash to the artist. Not while a claim of that show is unchecked: its amount
 * could still join the total the artist is asked to confirm.
 */
export async function markSettlementPaidOut(db: Db, actor: VenueActor, id: string) {
  await db.transaction(async (tx) => {
    const row = await lockSettlement(tx, id, eq(settlement.venueId, actor.venueId));
    if (row.status === "paid_out") return;
    if ((await pendingAtShow(tx, row.performanceId, actor.venueId)) > 0) throw new FormError("status", "claimsPending");
    // Under the show's lock, the total is the confirmed amounts as they stand now.
    await syncSettlements(tx, row.performanceId);
    await tx
      .update(settlement)
      .set({ status: settlementMachine.transition(row.status, "paid_out"), paidOutAt: sql`now()` })
      .where(and(eq(settlement.id, id), eq(settlement.status, row.status)));
  });
}

export type VenueClaim = {
  id: string;
  kind: "tip" | "request";
  at: Date;
  amount: number;
  currency: string;
  amountLocal: number;
  localCurrency: string;
  artistName: string;
  songTitle: string | null;
};

/**
 * "I sent it" claims that should have reached the venue's account for an artist: amount and time,
 * what checking an account needs. Messages, comments and contacts are the artist's (docs/03).
 */
export async function listVenueClaims(db: Db, actor: VenueActor): Promise<VenueClaim[]> {
  const [tips, requests] = await Promise.all([
    db
      .select({
        id: tip.id,
        at: tip.createdAt,
        amount: tip.amount,
        currency: tip.currency,
        amountLocal: tip.amountLocal,
        localCurrency: tip.localCurrency,
        artistName: artist.displayName,
      })
      .from(tip)
      .innerJoin(artist, eq(artist.id, tip.artistId))
      .where(and(eq(tip.venueId, actor.venueId), eq(tip.receiverKind, "venue_for_artist"), eq(tip.status, "claimed"), gt(tip.amount, 0)))
      .limit(100),
    db
      .select({
        id: songRequest.id,
        at: songRequest.createdAt,
        amount: songRequest.amount,
        currency: songRequest.currency,
        amountLocal: songRequest.amountLocal,
        localCurrency: songRequest.localCurrency,
        artistName: artist.displayName,
        songTitle: song.title,
      })
      .from(songRequest)
      .innerJoin(performance, eq(performance.id, songRequest.performanceId))
      .innerJoin(artist, eq(artist.id, performance.artistId))
      .innerJoin(song, eq(song.id, songRequest.songId))
      .where(and(eq(songRequest.status, "paid_claimed"), eq(performance.payoutMode, "via_venue"), eq(performance.payoutVenueId, actor.venueId)))
      .limit(100),
  ]);
  return [
    ...tips.map((t) => ({ ...t, kind: "tip" as const, songTitle: null })),
    ...requests.map((r) => ({ ...r, kind: "request" as const })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The venue saw a tip for the artist arrive in its account, or found nothing. */
export async function answerVenueTip(db: Db, actor: VenueActor, tipId: string, to: "confirmed" | "rejected") {
  if (!uuid.safeParse(tipId).success) throw new NotFoundError("tip");
  await db.transaction(async (tx) => {
    const mine = and(eq(tip.id, tipId), eq(tip.venueId, actor.venueId), eq(tip.receiverKind, "venue_for_artist"));
    const [found] = await tx.select({ performanceId: tip.performanceId }).from(tip).where(mine);
    if (found?.performanceId) await lockShow(tx, found.performanceId);
    const [row] = await tx.select({ id: tip.id, status: tip.status, performanceId: tip.performanceId }).from(tip).where(mine).for("update");
    if (!row) throw new NotFoundError("tip");
    if (row.status === to) return;
    await moveTip(tx, row, to, actor.accountId);
  });
}

/** The venue saw a paid request's money arrive. Only requests at its own via_venue shows. */
export async function confirmVenueRequest(db: Db, actor: VenueActor, requestId: string) {
  if (!uuid.safeParse(requestId).success) throw new NotFoundError("request");
  await db.transaction(async (tx) => {
    const mine = and(eq(songRequest.id, requestId), eq(performance.payoutMode, "via_venue"), eq(performance.payoutVenueId, actor.venueId));
    const [found] = await tx.select({ performanceId: songRequest.performanceId }).from(songRequest).innerJoin(performance, eq(performance.id, songRequest.performanceId)).where(mine);
    if (!found) throw new NotFoundError("request");
    await lockShow(tx, found.performanceId);
    const [row] = await tx
      .select({ id: songRequest.id, status: songRequest.status, performanceId: songRequest.performanceId })
      .from(songRequest)
      .innerJoin(performance, eq(performance.id, songRequest.performanceId))
      .where(mine)
      .for("update", { of: songRequest });
    if (!row) throw new NotFoundError("request");
    if (row.status === "paid_confirmed" || row.status === "played") return;
    await confirmRequestPaid(tx, row);
  });
}

/** Open settlements, for the dashboard homes. */
export async function countOpenSettlements(db: Db, owner: { artistId: string } | { venueId: string }): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(settlement)
    .where(
      and(
        "artistId" in owner ? eq(settlement.artistId, owner.artistId) : eq(settlement.venueId, owner.venueId),
        inArray(settlement.status, "artistId" in owner ? ["paid_out"] : ["open", "disputed"]),
      ),
    );
  return row?.n ?? 0;
}
