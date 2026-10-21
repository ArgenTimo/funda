import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { eventType, inboxRequestStatus, learnRequestStatus, reviewAuthorKind, shortLinkTarget } from "./enums";
import { account, artist, venue } from "./people";
import { performance } from "./shows";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const review = pgTable(
  "review",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    performanceId: uuid("performance_id").references(() => performance.id, { onDelete: "set null" }),
    rating: integer("rating").notNull(),
    text: text("text"),
    authorKind: reviewAuthorKind("author_kind").notNull().default("listener"),
    deviceHash: text("device_hash"),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    check("review_rating_range", sql`${t.rating} between 1 and 5`),
    // Without a device hash a listener review would escape the one-per-device rule below.
    check("review_listener_has_device", sql`${t.authorKind} <> 'listener' or ${t.deviceHash} is not null`),
    // One review per device per show (docs/01, fairness rules).
    uniqueIndex("review_once_per_device")
      .on(t.performanceId, t.deviceHash)
      .where(sql`${t.deviceHash} is not null and ${t.performanceId} is not null`),
    index("review_artist_idx").on(t.artistId, t.createdAt),
  ],
).enableRLS();

/** From the venue booking page, no account. */
export const bookingRequest = pgTable(
  "booking_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    venueId: uuid("venue_id").references(() => venue.id, { onDelete: "set null" }),
    venueName: text("venue_name").notNull(),
    contact: text("contact").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    message: text("message"),
    deviceHash: text("device_hash"),
    status: inboxRequestStatus("status").notNull().default("new"),
    /** The show added to the schedule when the artist accepted (step 7b); cancelled with it. */
    performanceId: uuid("performance_id").references(() => performance.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("booking_request_artist_idx").on(t.artistId, t.status)],
).enableRLS();

/** Private events: corporate party, birthday, wedding, other. */
export const eventRequest = pgTable(
  "event_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    eventType: eventType("event_type").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    durationMin: integer("duration_min").notNull(),
    city: text("city").notNull(),
    place: text("place"),
    guests: integer("guests"),
    /** Minor units of `currency`. */
    budget: bigint("budget", { mode: "number" }),
    currency: text("currency"),
    contact: text("contact").notNull(),
    message: text("message"),
    deviceHash: text("device_hash"),
    status: inboxRequestStatus("status").notNull().default("new"),
    createdAt: createdAt(),
  },
  (t) => [index("event_request_artist_idx").on(t.artistId, t.status)],
).enableRLS();

/** From registered venues (v0.2). */
export const venueInvitation = pgTable("venue_invitation", {
  id: uuid("id").primaryKey().defaultRandom(),
  venueId: uuid("venue_id")
    .notNull()
    .references(() => venue.id, { onDelete: "cascade" }),
  artistId: uuid("artist_id")
    .notNull()
    .references(() => artist.id, { onDelete: "cascade" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  /** Minor units of `currency`. */
  offeredAmount: bigint("offered_amount", { mode: "number" }),
  currency: text("currency"),
  message: text("message"),
  status: inboxRequestStatus("status").notNull().default("new"),
  createdAt: createdAt(),
}).enableRLS();

export const availabilitySlot = pgTable(
  "availability_slot",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** RFC 5545 RRULE, or null for a one-off slot. */
    recurringRule: text("recurring_rule"),
    createdAt: createdAt(),
  },
  (t) => [index("availability_slot_artist_idx").on(t.artistId, t.startsAt)],
).enableRLS();

/** v0.2: a venue asks the artist to learn songs. */
export const learnRequest = pgTable("learn_request", {
  id: uuid("id").primaryKey().defaultRandom(),
  venueId: uuid("venue_id")
    .notNull()
    .references(() => venue.id, { onDelete: "cascade" }),
  artistId: uuid("artist_id")
    .notNull()
    .references(() => artist.id, { onDelete: "cascade" }),
  spotifyUrls: text("spotify_urls").array().notNull().default(sql`'{}'::text[]`),
  comment: text("comment"),
  status: learnRequestStatus("status").notNull().default("new"),
  createdAt: createdAt(),
}).enableRLS();

/** QR redirects: /q/{code} → an internal page, so a printed card never needs reprinting. */
export const shortLink = pgTable(
  "short_link",
  {
    code: text("code").primaryKey(),
    targetKind: shortLinkTarget("target_kind").notNull(),
    targetId: uuid("target_id").notNull(),
    createdBy: uuid("created_by").references(() => account.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  // One code per destination: every card printed for the live page carries the same code.
  (t) => [uniqueIndex("short_link_one_per_target").on(t.targetKind, t.targetId)],
).enableRLS();
