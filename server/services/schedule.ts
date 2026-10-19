import { and, asc, desc, eq, gte, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { availabilitySlot, bookingRequest, eventRequest, performance, venue } from "@/db/schema";
import { performanceMachine } from "@/lib/domain/performance";
import { NotFoundError, type ArtistActor } from "./actor";
import { DEFAULT_TIME_ZONE, nextWeekday, zonedSpan } from "@/lib/time";
import { FormError, localDateTime, optionalLocalDateTime, parseForm, uuid } from "./forms";

// Shows (performance rows the artist plans) and free slots. Live state belongs to stage mode (step 4).

export async function listVenues(db: Db) {
  return db.select({ id: venue.id, name: venue.name, city: venue.city }).from(venue).orderBy(asc(venue.name));
}

export async function listShows(db: Db, actor: ArtistActor, now: Date) {
  const shows = await db
    .select({
      id: performance.id,
      startsAt: performance.startsAt,
      endsAt: performance.endsAt,
      status: performance.status,
      venueId: performance.venueId,
      // A night accepted from the inbox at a bar Funda does not know keeps the name the bar gave.
      venueName: sql<string | null>`coalesce(${venue.name}, ${bookingRequest.venueName})`,
    })
    .from(performance)
    .leftJoin(venue, eq(venue.id, performance.venueId))
    .leftJoin(bookingRequest, eq(bookingRequest.performanceId, performance.id))
    .where(eq(performance.artistId, actor.artistId))
    .orderBy(desc(performance.startsAt));
  const isUpcoming = (s: (typeof shows)[number]) => s.status === "live" || (s.status === "scheduled" && (s.endsAt ?? s.startsAt) >= now);
  return { upcoming: shows.filter(isUpcoming).reverse(), past: shows.filter((s) => !isUpcoming(s)).slice(0, 20) };
}

/** Accepted private events still ahead: only the artist sees them, so a bar is not booked on top. */
export async function listPrivateEvents(db: Db, actor: ArtistActor, now: Date) {
  return db
    .select({ id: eventRequest.id, startsAt: eventRequest.startsAt, durationMin: eventRequest.durationMin, eventType: eventRequest.eventType, city: eventRequest.city })
    .from(eventRequest)
    .where(and(eq(eventRequest.artistId, actor.artistId), eq(eventRequest.status, "accepted"), gte(eventRequest.startsAt, now)))
    .orderBy(asc(eventRequest.startsAt));
}

const showSchema = z.object({
  venueId: z.string().transform((v) => (v === "" ? null : v)).refine((v) => v === null || uuid.safeParse(v).success, "venue"),
  startsAt: localDateTime,
  endsAt: optionalLocalDateTime,
});

async function parseShow(db: Db, form: FormData, now: Date) {
  const input = parseForm(showSchema, form);
  if (input.startsAt < now) throw new FormError("startsInPast");
  if (input.endsAt && input.endsAt <= input.startsAt) throw new FormError("endsAt");
  if (input.venueId) {
    const [known] = await db.select({ id: venue.id }).from(venue).where(eq(venue.id, input.venueId));
    if (!known) throw new FormError("venueId");
  }
  return input;
}

export async function createShow(db: Db, actor: ArtistActor, form: FormData, now: Date) {
  const input = await parseShow(db, form, now);
  await db.insert(performance).values({ ...input, artistId: actor.artistId, source: "manual", status: "scheduled" });
}

async function ownedShow(db: Db, actor: ArtistActor, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("show");
  const [row] = await db
    .select({ id: performance.id, status: performance.status })
    .from(performance)
    .where(and(eq(performance.id, id), eq(performance.artistId, actor.artistId)));
  if (!row) throw new NotFoundError("show");
  return row;
}

/** Only a show that has not started can be rescheduled. */
export async function updateShow(db: Db, actor: ArtistActor, id: string, form: FormData, now: Date) {
  const show = await ownedShow(db, actor, id);
  if (show.status !== "scheduled") throw new FormError("status");
  const input = await parseShow(db, form, now);
  await db
    .update(performance)
    .set(input)
    .where(and(eq(performance.id, id), eq(performance.status, "scheduled")));
}

export async function cancelShow(db: Db, actor: ArtistActor, id: string) {
  const show = await ownedShow(db, actor, id);
  // A second tap on a slow network finds it already cancelled: nothing more to do.
  if (show.status === "cancelled") return;
  const to = performanceMachine.transition(show.status, "cancelled");
  // The status guard makes a double click a no-op instead of a second transition.
  await db
    .update(performance)
    .set({ status: to })
    .where(and(eq(performance.id, id), eq(performance.status, show.status)));
}

export async function listSlots(db: Db, actor: ArtistActor, now: Date) {
  return db
    .select()
    .from(availabilitySlot)
    // Future one-off slots, and every weekly slot.
    .where(and(eq(availabilitySlot.artistId, actor.artistId), or(gte(availabilitySlot.endsAt, now), isNotNull(availabilitySlot.recurringRule))))
    .orderBy(asc(availabilitySlot.startsAt));
}

/** v0.1 offers one-off slots and weekly repetition only. */
export const WEEKLY_RULE = "FREQ=WEEKLY";

const slotSchema = z.object({
  mode: z.enum(["weekly", "once"]),
  weekday: z.coerce.number().int().min(1).max(7).optional(),
  date: z.string().optional(),
  from: z.string(),
  to: z.string(),
});

/**
 * A free slot: every week on a weekday, or once on a date; "21:00"–"02:00" runs past midnight.
 * A weekly slot is stored from its next occurrence, with FREQ=WEEKLY.
 */
export async function createSlot(db: Db, actor: ArtistActor, form: FormData, now: Date) {
  const input = parseForm(slotSchema, form);
  let date: string;
  if (input.mode === "weekly") {
    if (!input.weekday) throw new FormError("weekday");
    date = nextWeekday(now, input.weekday, DEFAULT_TIME_ZONE);
  } else {
    if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new FormError("date");
    date = input.date;
  }
  const span = zonedSpan(date, input.from, input.to);
  if (!span) throw new FormError(/^\d{2}:\d{2}$/.test(input.from) ? "to" : "from");
  if (input.mode === "once" && span.endsAt < now) throw new FormError("date");
  await db.insert(availabilitySlot).values({
    artistId: actor.artistId,
    ...span,
    recurringRule: input.mode === "weekly" ? WEEKLY_RULE : null,
  });
}

export async function deleteSlot(db: Db, actor: ArtistActor, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("slot");
  const rows = await db
    .delete(availabilitySlot)
    .where(and(eq(availabilitySlot.id, id), eq(availabilitySlot.artistId, actor.artistId)))
    .returning({ id: availabilitySlot.id });
  if (rows.length === 0) throw new NotFoundError("slot");
}
