import { and, eq, inArray, isNotNull, sql, type AnyColumn, type SQL } from "drizzle-orm";

import type { Db } from "@/db/client";
import { performance, queueItem, settlement, songRequest, tip } from "@/db/schema";
import { settlementTotals } from "@/lib/domain/settlement";
import { songRequestMachine, type SongRequestStatus } from "@/lib/domain/song-request";
import { tipMachine } from "@/lib/domain/tip";

// Money transitions shared by the artist's stage and the venue's dashboard (docs/05): whoever
// confirms, a request or a tip moves the same way and a via_venue show's settlement follows.
// Callers check ownership and take the row locks; these run inside their transaction.

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Money sent "through the venue" to a venue somebody runs is that venue's to confirm: only it can see
 * its account, and every confirmed amount becomes a debt it owes the artist (docs/08). A venue nobody
 * runs leaves the artist to keep the ledger alone (docs/05).
 */
export const venueIsRun = (venueId: SQL | AnyColumn) =>
  sql<boolean>`exists (select 1 from venue v join account a on a.id = v.claimed_by_account_id where v.id = ${venueId} and a.disabled_at is null)`;

/**
 * Every money write of a show takes the show's row first, then its own rows (the order endShow
 * uses): two confirmations, or a confirmation and the end of the show, then run one after the other
 * and each settlement total is summed after the other's rows are in.
 */
export async function lockShow(tx: Tx, performanceId: string) {
  await tx.select({ id: performance.id }).from(performance).where(eq(performance.id, performanceId)).for("update");
}

export async function moveRequest(tx: Tx, request: { id: string; status: SongRequestStatus }, to: SongRequestStatus) {
  const next = songRequestMachine.transition(request.status, to);
  await tx
    .update(songRequest)
    .set(next === "paid_confirmed" ? { status: next, paidConfirmedAt: sql`now()` } : { status: next })
    .where(and(eq(songRequest.id, request.id), eq(songRequest.status, request.status)));
}

/** Whether a request's song was already played tonight. */
export async function wasPlayed(tx: Tx, requestId: string): Promise<boolean> {
  const [item] = await tx
    .select({ id: queueItem.id })
    .from(queueItem)
    .where(and(eq(queueItem.requestId, requestId), eq(queueItem.state, "played")))
    .limit(1);
  return Boolean(item);
}

/** The listener said "I sent it" and the money arrived. A song already played finishes the request. */
export async function confirmRequestPaid(tx: Tx, request: { id: string; status: SongRequestStatus; performanceId: string }) {
  await moveRequest(tx, request, "paid_confirmed");
  if (await wasPlayed(tx, request.id)) await moveRequest(tx, { id: request.id, status: "paid_confirmed" }, "played");
  await syncSettlements(tx, request.performanceId);
}

export async function moveTip(
  tx: Tx,
  row: { id: string; status: "claimed" | "confirmed" | "rejected"; performanceId: string | null },
  to: "confirmed" | "rejected",
  accountId: string,
) {
  const next = tipMachine.transition(row.status, to);
  await tx
    .update(tip)
    .set({ status: next, confirmedByAccountId: accountId })
    .where(and(eq(tip.id, row.id), eq(tip.status, row.status)));
  if (next === "confirmed" && row.performanceId) await syncSettlements(tx, row.performanceId);
}

/**
 * The confirmed amounts that reached the venue for the artist at a show: tips sent to the venue's
 * details, and paid requests (a via_venue show showed the venue's details for every request). Each at
 * the time it was sent from the show.
 */
export async function ledgerOf(tx: Tx | Db, performanceId: string, venueId: string) {
  const [tips, requests] = await Promise.all([
    tx
      .select({ id: tip.id, at: tip.createdAt, amount: tip.amount, currency: tip.currency, amountLocal: tip.amountLocal, localCurrency: tip.localCurrency })
      .from(tip)
      .where(and(eq(tip.performanceId, performanceId), eq(tip.receiverKind, "venue_for_artist"), eq(tip.venueId, venueId), eq(tip.status, "confirmed"))),
    tx
      .select({
        id: songRequest.id,
        at: songRequest.createdAt,
        amount: songRequest.amount,
        currency: songRequest.currency,
        amountLocal: songRequest.amountLocal,
        localCurrency: songRequest.localCurrency,
      })
      .from(songRequest)
      .where(and(eq(songRequest.performanceId, performanceId), isNotNull(songRequest.paidConfirmedAt))),
  ]);
  return [...tips.map((t) => ({ ...t, kind: "tip" as const })), ...requests.map((r) => ({ ...r, kind: "request" as const }))]
    .filter((entry) => entry.amountLocal > 0)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * Bring a via_venue show's settlements up to date once it has ended (docs/05 step 4): one per
 * currency, total = the confirmed amounts to the cent. A claim confirmed after the show ended adds to
 * a settlement still open or disputed; one marked paid out or confirmed is never changed (paying out
 * waits for every claim, see `markSettlementPaidOut`).
 */
export async function syncSettlements(tx: Tx, performanceId: string) {
  const [show] = await tx
    .select({
      status: performance.status,
      artistId: performance.artistId,
      payoutMode: performance.payoutMode,
      payoutVenueId: performance.payoutVenueId,
      venueRun: venueIsRun(performance.payoutVenueId),
    })
    .from(performance)
    .where(eq(performance.id, performanceId))
    .for("update");
  // A venue nobody runs cannot pay out: the artist keeps that ledger alone (their confirmed tips).
  if (!show || show.status !== "ended" || show.payoutMode !== "via_venue" || !show.payoutVenueId || !show.venueRun) return;
  const totals = settlementTotals(await ledgerOf(tx, performanceId, show.payoutVenueId));
  for (const { currency, total } of totals) {
    await tx
      .insert(settlement)
      .values({ performanceId, venueId: show.payoutVenueId, artistId: show.artistId, currency, totalLocal: total })
      .onConflictDoUpdate({
        target: [settlement.performanceId, settlement.currency],
        set: { totalLocal: total },
        setWhere: inArray(settlement.status, ["open", "disputed"]),
      });
  }
}
