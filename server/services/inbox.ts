import { and, desc, eq, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { bookingRequest, eventRequest, performance, review, venue } from "@/db/schema";
import { inboxRequestMachine, type InboxRequestStatus } from "@/lib/domain/inbox-request";
import { performanceMachine } from "@/lib/domain/performance";
import { NotFoundError, type ArtistActor } from "./actor";
import { FormError, uuid } from "./forms";

// The artist's inbox (docs/01 "Artist — dashboard", docs/07 step 7): booking requests from bars,
// private event requests and reviews. Every call checks the row belongs to the signed-in artist.
// The answer to a stranger happens off the platform: the inbox gives one tap to their contact.

/** Answered requests stay in the inbox this long, so the artist can still find the contact. */
const ANSWERED_KEPT = 30;
const REVIEWS_SHOWN = 50;

export async function getInbox(db: Db, actor: ArtistActor) {
  // New ones by date, the soonest night first, and those whose date has passed after them; answered
  // ones by when they arrived.
  const order = (t: typeof bookingRequest | typeof eventRequest) =>
    sql`case when ${t.status} <> 'new' then 2 when ${t.startsAt} < now() then 1 else 0 end, case when ${t.status} = 'new' then ${t.startsAt} end asc`;
  const [bookings, events, reviews] = await Promise.all([
    db
      .select({ booking: bookingRequest, showStatus: performance.status })
      .from(bookingRequest)
      .leftJoin(performance, eq(performance.id, bookingRequest.performanceId))
      .where(eq(bookingRequest.artistId, actor.artistId))
      .orderBy(order(bookingRequest), desc(bookingRequest.createdAt))
      .limit(100),
    db
      .select()
      .from(eventRequest)
      .where(eq(eventRequest.artistId, actor.artistId))
      .orderBy(order(eventRequest), desc(eventRequest.createdAt))
      .limit(100),
    db
      .select({ id: review.id, rating: review.rating, text: review.text, authorKind: review.authorKind, hidden: review.hidden, createdAt: review.createdAt })
      .from(review)
      .where(eq(review.artistId, actor.artistId))
      .orderBy(desc(review.createdAt))
      .limit(REVIEWS_SHOWN),
  ]);
  // Every new request, and the most recent answered ones.
  const keep = <T extends { status: InboxRequestStatus }>(rows: T[]) => [...rows.filter((r) => r.status === "new"), ...rows.filter((r) => r.status !== "new").slice(0, ANSWERED_KEPT)];
  // "In your schedule" only while that show is still planned or on: it may be cancelled in Schedule.
  const withShow = bookings.map(({ booking, showStatus }) => ({ ...booking, inSchedule: showStatus === "scheduled" || showStatus === "live" }));
  return { bookings: keep(withShow), events: keep(events), reviews };
}

/** New booking and event requests, for the dashboard home. */
export async function countNew(db: Db, actor: ArtistActor): Promise<number> {
  const [row] = await db.execute<{ n: number }>(sql`
    select (select count(*) from booking_request where artist_id = ${actor.artistId} and status = 'new')::int
         + (select count(*) from event_request where artist_id = ${actor.artistId} and status = 'new')::int as n`);
  return row?.n ?? 0;
}

export type InboxAnswer = "accepted" | "declined" | "cancelled";

/**
 * Accept, decline or cancel a bar's request. Accepting puts the night in the schedule (a show with
 * the venue linked when a known venue has exactly that name); cancelling an accepted request cancels
 * that show too, if it has not started.
 */
export async function answerBooking(db: Db, actor: ArtistActor, id: string, to: InboxAnswer, now: Date) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("booking");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(bookingRequest)
      .where(and(eq(bookingRequest.id, id), eq(bookingRequest.artistId, actor.artistId)))
      .for("update");
    if (!row) throw new NotFoundError("booking");
    // A second tap on a slow network finds it already answered.
    if (row.status === to) return;
    inboxRequestMachine.transition(row.status, to);

    let performanceId = row.performanceId;
    if (to === "accepted") {
      // A night that is over cannot go into the schedule any more.
      if ((row.endsAt ?? row.startsAt) < now) throw new FormError("startsInPast");
      // Names are not unique: link a venue only when exactly one has this name.
      const named = await tx.select({ id: venue.id }).from(venue).where(sql`lower(${venue.name}) = lower(${row.venueName.trim()})`).limit(2);
      const known = named.length === 1 ? named[0] : undefined;
      const [show] = await tx
        .insert(performance)
        .values({ artistId: actor.artistId, venueId: known?.id ?? null, startsAt: row.startsAt, endsAt: row.endsAt, source: "booking", status: "scheduled" })
        .returning({ id: performance.id });
      performanceId = show!.id;
    }
    if (to === "cancelled" && row.performanceId) {
      const [show] = await tx.select({ status: performance.status }).from(performance).where(eq(performance.id, row.performanceId));
      if (show?.status === "scheduled") {
        await tx
          .update(performance)
          .set({ status: performanceMachine.transition("scheduled", "cancelled") })
          .where(and(eq(performance.id, row.performanceId), eq(performance.status, "scheduled")));
      }
    }
    await tx
      .update(bookingRequest)
      .set({ status: to, performanceId })
      .where(and(eq(bookingRequest.id, id), eq(bookingRequest.status, row.status)));
  });
}

/** A private event is not put on the public schedule: accepting only records the answer. */
export async function answerEvent(db: Db, actor: ArtistActor, id: string, to: InboxAnswer) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("event");
  const [row] = await db
    .select({ status: eventRequest.status })
    .from(eventRequest)
    .where(and(eq(eventRequest.id, id), eq(eventRequest.artistId, actor.artistId)));
  if (!row) throw new NotFoundError("event");
  if (row.status === to) return;
  inboxRequestMachine.transition(row.status, to);
  await db
    .update(eventRequest)
    .set({ status: to })
    .where(and(eq(eventRequest.id, id), eq(eventRequest.status, row.status)));
}

/** Hide a review from every public page, or show it again (docs/04 `hideReview`). */
export async function setReviewHidden(db: Db, actor: ArtistActor, id: string, hidden: boolean) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("review");
  const rows = await db
    .update(review)
    .set({ hidden })
    .where(and(eq(review.id, id), eq(review.artistId, actor.artistId)))
    .returning({ id: review.id });
  if (rows.length === 0) throw new NotFoundError("review");
}
