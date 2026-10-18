import { and, asc, desc, eq, gte, isNotNull, or } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { availabilitySlot, performance, venue } from "@/db/schema";
import { performanceMachine } from "@/lib/domain/performance";
import { NotFoundError, type ArtistActor } from "./actor";
import { FormError, localDateTime, optionalLocalDateTime, parseForm, uuid } from "./forms";

// Shows (performance rows the artist plans) and free slots. Live state belongs to stage mode (step 4).

export async function listVenues(db: Db) {
  return db.select({ id: venue.id, name: venue.name, city: venue.city }).from(venue).orderBy(asc(venue.name));
}

export async function listShows(db: Db, actor: ArtistActor, now: Date) {
  const shows = await db
    .select({ id: performance.id, startsAt: performance.startsAt, endsAt: performance.endsAt, status: performance.status, venueId: performance.venueId, venueName: venue.name })
    .from(performance)
    .leftJoin(venue, eq(venue.id, performance.venueId))
    .where(eq(performance.artistId, actor.artistId))
    .orderBy(desc(performance.startsAt));
  const isUpcoming = (s: (typeof shows)[number]) => s.status === "live" || (s.status === "scheduled" && (s.endsAt ?? s.startsAt) >= now);
  return { upcoming: shows.filter(isUpcoming).reverse(), past: shows.filter((s) => !isUpcoming(s)).slice(0, 20) };
}

const showSchema = z.object({
  venueId: z.string().transform((v) => (v === "" ? null : v)).refine((v) => v === null || uuid.safeParse(v).success, "venue"),
  startsAt: localDateTime,
  endsAt: optionalLocalDateTime,
});

async function parseShow(db: Db, form: FormData) {
  const input = parseForm(showSchema, form);
  if (input.endsAt && input.endsAt <= input.startsAt) throw new FormError("endsAt");
  if (input.venueId) {
    const [known] = await db.select({ id: venue.id }).from(venue).where(eq(venue.id, input.venueId));
    if (!known) throw new FormError("venueId");
  }
  return input;
}

export async function createShow(db: Db, actor: ArtistActor, form: FormData) {
  const input = await parseShow(db, form);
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
export async function updateShow(db: Db, actor: ArtistActor, id: string, form: FormData) {
  const show = await ownedShow(db, actor, id);
  if (show.status !== "scheduled") throw new FormError("status");
  const input = await parseShow(db, form);
  await db
    .update(performance)
    .set(input)
    .where(and(eq(performance.id, id), eq(performance.status, "scheduled")));
}

export async function cancelShow(db: Db, actor: ArtistActor, id: string) {
  const show = await ownedShow(db, actor, id);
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
  startsAt: localDateTime,
  endsAt: localDateTime,
  weekly: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

export async function createSlot(db: Db, actor: ArtistActor, form: FormData) {
  const input = parseForm(slotSchema, form);
  if (input.endsAt <= input.startsAt) throw new FormError("endsAt");
  await db.insert(availabilitySlot).values({
    artistId: actor.artistId,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    recurringRule: input.weekly ? WEEKLY_RULE : null,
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
