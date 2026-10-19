import { sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import type { Db } from "@/db/client";
import { bookingRequest, eventRequest } from "@/db/schema";
import { isCurrency, MAX_MAJOR_AMOUNT, minorDigits } from "@/lib/domain/currency";
import { isRateKind, rateNeedsAmount, type RateItem } from "@/lib/domain/rates";
import { freeSlots } from "@/lib/domain/slots";
import { hasModule, normalizeModules } from "@/lib/modules";
import { PublicActionError } from "@/lib/public-action";
import { DEFAULT_TIME_ZONE, zonedLocalToUtc, zonedSpan } from "@/lib/time";
import { getPublicReviews, httpsOnly, type PublicReviews } from "./profile-page";

// The bar owner's page and the private event form (docs/01 "Venue — booking page", "About the
// artist"): read through the public views, written through the public pipeline, no account. What a
// stranger types lands in the artist's inbox (step 7b) and nowhere public.

export const BOOKING_SONGS = 10;
/** A request further ahead than this is a typo, not a booking. */
const MAX_DAYS_AHEAD = 400;

type ArtistRow = {
  id: string;
  slug: string;
  display_name: string;
  tagline: string | null;
  photo_url: string | null;
  video_url: string | null;
  terms_text: string | null;
  rates: { items?: unknown[]; note?: string } | null;
  modules: unknown;
};

async function publicArtist(db: Db, slug: string) {
  const [row] = await db.execute<ArtistRow>(
    sql`select id, slug, display_name, tagline, photo_url, video_url, terms_text, rates, modules from public_artist where slug = ${slug}`,
  );
  return row ? { ...row, modules: normalizeModules(row.modules) } : null;
}

/** Rate lines as stored, kept only when they are well formed: the page must never trip on one. */
function rateLines(rates: ArtistRow["rates"]): { items: RateItem[]; note: string | null } | null {
  if (!rates) return null;
  const items = (Array.isArray(rates.items) ? rates.items : []).filter((item): item is RateItem => {
    const i = item as Partial<RateItem>;
    if (typeof i?.id !== "string" || typeof i.label !== "string" || typeof i.kind !== "string" || !isRateKind(i.kind)) return false;
    // A priced line without a usable amount would read as something else: leave it out.
    return !rateNeedsAmount(i.kind) || (typeof i.amount === "number" && typeof i.currency === "string" && isCurrency(i.currency));
  });
  const note = typeof rates.note === "string" && rates.note.trim() ? rates.note : null;
  return items.length > 0 || note ? { items, note } : null;
}

export type BookingPage = {
  artist: { slug: string; displayName: string; tagline: string | null; photoUrl: string | null; videoUrl: string | null; termsText: string | null };
  songs: Array<{ id: string; title: string; originalArtist: string | null }>;
  /** Null unless the artist chose to show rates to bars (docs/08). */
  rates: { items: RateItem[]; note: string | null } | null;
  slots: Array<{ startsAt: string; endsAt: string; weekly: boolean }>;
  reviews: PublicReviews;
  events: boolean;
  profile: boolean;
};

export async function getBookingPage(db: Db, slug: string, now: Date): Promise<BookingPage | null> {
  const artist = await publicArtist(db, slug);
  if (!artist || !hasModule(artist, "booking")) return null;
  const [songs, slots, busy, reviews] = await Promise.all([
    db.execute<{ id: string; title: string; original_artist: string | null }>(
      sql`select id, title, original_artist from public_song where artist_id = ${artist.id} order by sort, title limit ${BOOKING_SONGS}`,
    ),
    db.execute<{ starts_at: Date; ends_at: Date; recurring_rule: string | null }>(
      sql`select starts_at, ends_at, recurring_rule from public_availability where artist_id = ${artist.id} and (ends_at >= ${now.toISOString()} or recurring_rule is not null)`,
    ),
    // Shows already planned take their time out of the free slots; one without an end blocks 4 hours.
    db.execute<{ starts_at: Date; ends_at: Date }>(sql`
      select starts_at, coalesce(ends_at, starts_at + interval '4 hours') as ends_at from public_performance
      where artist_id = ${artist.id} and status in ('scheduled', 'live') and coalesce(ends_at, starts_at + interval '4 hours') >= ${now.toISOString()}`),
    getPublicReviews(db, artist.id),
  ]);
  const free = freeSlots(
    [...slots].map((s) => ({ startsAt: new Date(s.starts_at), endsAt: new Date(s.ends_at), recurringRule: s.recurring_rule })),
    [...busy].map((b) => ({ startsAt: new Date(b.starts_at), endsAt: new Date(b.ends_at) })),
    now,
  );
  return {
    artist: {
      slug: artist.slug,
      displayName: artist.display_name,
      tagline: artist.tagline,
      photoUrl: httpsOnly(artist.photo_url),
      videoUrl: httpsOnly(artist.video_url),
      termsText: artist.terms_text?.trim() || null,
    },
    songs: [...songs].map((s) => ({ id: s.id, title: s.title, originalArtist: s.original_artist })),
    rates: rateLines(artist.rates),
    slots: free.map((s) => ({ startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString(), weekly: s.weekly })),
    reviews,
    events: hasModule(artist, "events"),
    profile: hasModule(artist, "artist_profile"),
  };
}

export const getBookingPageCached = cache((slug: string, db: Db) => getBookingPage(db, slug, new Date()));

export type EventPage = { artist: { slug: string; displayName: string; photoUrl: string | null }; profile: boolean };

export async function getEventPage(db: Db, slug: string): Promise<EventPage | null> {
  const artist = await publicArtist(db, slug);
  if (!artist || !hasModule(artist, "events")) return null;
  return { artist: { slug: artist.slug, displayName: artist.display_name, photoUrl: httpsOnly(artist.photo_url) }, profile: hasModule(artist, "artist_profile") };
}

export const getEventPageCached = cache((slug: string, db: Db) => getEventPage(db, slug));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();

/** Not over yet, not absurdly far ahead. A night already on (a free slot offered right now) still counts. */
function checkWhen(startsAt: Date, now: Date, endsAt: Date | null = null) {
  if ((endsAt ?? startsAt).getTime() < now.getTime()) throw new PublicActionError(400, "in_past");
  if (startsAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000) throw new PublicActionError(400, "too_far");
}

export const bookingInput = z
  .object({
    artistSlug: z.string().min(1).max(80),
    venueName: text(120),
    contact: z.string().trim().min(3).max(120),
    date,
    from: time,
    to: time.optional(),
    message: optionalText(1000),
  })
  .strict();

/** A bar asks for a date (docs/04 `/api/booking-request`): `new` in the artist's inbox. */
export async function createBookingRequest(db: Db, input: z.infer<typeof bookingInput>, deviceHash: string, now: Date) {
  const artist = await publicArtist(db, input.artistSlug);
  if (!artist || !hasModule(artist, "booking")) throw new PublicActionError(404, "not_found");
  // "21:00"–"02:00" is one night, as in the artist's own slots.
  const span = input.to ? zonedSpan(input.date, input.from, input.to, DEFAULT_TIME_ZONE) : null;
  // An end time that makes no span ("21:00"–"21:00") is refused, not silently dropped.
  if (input.to && !span) throw new PublicActionError(400, "invalid");
  const startsAt = span?.startsAt ?? zonedLocalToUtc(`${input.date}T${input.from}`, DEFAULT_TIME_ZONE);
  if (!startsAt) throw new PublicActionError(400, "invalid");
  checkWhen(startsAt, now, span?.endsAt ?? null);
  await db.insert(bookingRequest).values({
    artistId: artist.id,
    venueName: input.venueName,
    contact: input.contact,
    startsAt,
    endsAt: span?.endsAt ?? null,
    message: input.message || null,
    deviceHash,
  });
  return { ok: true };
}

export const eventTypes = ["corporate", "birthday", "wedding", "other"] as const;

export const eventInput = z
  .object({
    artistSlug: z.string().min(1).max(80),
    eventType: z.enum(eventTypes),
    date,
    time,
    durationMin: z.number().int().min(15).max(24 * 60),
    city: text(80),
    place: optionalText(160),
    guests: z.number().int().min(1).max(100_000).optional(),
    /** Minor units of `currency`. */
    budget: z.number().int().min(0).optional(),
    currency: z.string().refine(isCurrency).optional(),
    contact: z.string().trim().min(3).max(120),
    message: optionalText(1000),
  })
  .strict()
  .refine((v) => v.budget === undefined || v.currency !== undefined, { path: ["currency"] });

/** Someone wants the artist at a party (docs/04 `/api/event-request`): `new` in the artist's inbox. */
export async function createEventRequest(db: Db, input: z.infer<typeof eventInput>, deviceHash: string, now: Date) {
  const artist = await publicArtist(db, input.artistSlug);
  if (!artist || !hasModule(artist, "events")) throw new PublicActionError(404, "not_found");
  const startsAt = zonedLocalToUtc(`${input.date}T${input.time}`, DEFAULT_TIME_ZONE);
  if (!startsAt) throw new PublicActionError(400, "invalid");
  checkWhen(startsAt, now);
  if (input.budget !== undefined && input.currency && isCurrency(input.currency) && input.budget > MAX_MAJOR_AMOUNT * 10 ** minorDigits(input.currency)) {
    throw new PublicActionError(400, "invalid");
  }
  await db.insert(eventRequest).values({
    artistId: artist.id,
    eventType: input.eventType,
    startsAt,
    durationMin: input.durationMin,
    city: input.city,
    place: input.place || null,
    guests: input.guests ?? null,
    budget: input.budget ?? null,
    currency: input.budget !== undefined ? (input.currency ?? null) : null,
    contact: input.contact,
    message: input.message || null,
    deviceHash,
  });
  return { ok: true };
}
