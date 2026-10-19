import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { payoutMode, performanceSource, performanceStatus, queueOrigin, queueState, songRequestStatus } from "./enums";
import { artist, venue } from "./people";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Money as entered plus what it was worth then (docs/03): integer minor units, never floats. */
export const moneyColumns = () => ({
  amount: bigint("amount", { mode: "number" }).notNull(),
  currency: text("currency").notNull(),
  amountUsd: bigint("amount_usd", { mode: "number" }).notNull(),
  amountLocal: bigint("amount_local", { mode: "number" }).notNull(),
  localCurrency: text("local_currency").notNull(),
  fxFetchedAt: timestamp("fx_fetched_at", { withTimezone: true }),
});

export const song = pgTable(
  "song",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    originalArtist: text("original_artist"),
    key: text("key"),
    durationSec: integer("duration_sec"),
    /** PRIVATE (CLAUDE.md rule 3): owner-only queries and the stage UI, never a public surface. */
    lyricsChords: text("lyrics_chords"),
    spotifyUrl: text("spotify_url"),
    requestable: boolean("requestable").notNull().default(true),
    /** USD minor units. */
    minRequestAmountUsd: bigint("min_request_amount_usd", { mode: "number" }),
    sort: integer("sort").notNull().default(0),
    /** Removed from the repertoire; kept because requests and votes may point at it. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("song_artist_sort_idx").on(t.artistId, t.sort)],
).enableRLS();

export const performance = pgTable(
  "performance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    venueId: uuid("venue_id").references(() => venue.id, { onDelete: "set null" }),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    status: performanceStatus("status").notNull().default("scheduled"),
    currentSongId: uuid("current_song_id").references((): AnyPgColumn => song.id, { onDelete: "set null" }),
    source: performanceSource("source").notNull().default("manual"),
    payoutMode: payoutMode("payout_mode").notNull().default("artist_direct"),
    payoutVenueId: uuid("payout_venue_id").references(() => venue.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("performance_artist_starts_idx").on(t.artistId, t.startsAt),
    // An artist plays one show at a time.
    uniqueIndex("performance_one_live_per_artist").on(t.artistId).where(sql`${t.status} = 'live'`),
  ],
).enableRLS();

export const songRequest = pgTable(
  "song_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    performanceId: uuid("performance_id")
      .notNull()
      .references(() => performance.id, { onDelete: "cascade" }),
    // Money history outlives the repertoire: a song with requests is archived, not deleted.
    songId: uuid("song_id")
      .notNull()
      .references(() => song.id, { onDelete: "restrict" }),
    ...moneyColumns(),
    comment: text("comment"),
    contact: text("contact"),
    deviceHash: text("device_hash").notNull(),
    /** SHA-256 of the status token handed to the listener's device; the token itself is not stored. */
    statusTokenHash: text("status_token_hash").notNull(),
    status: songRequestStatus("status").notNull().default("pending"),
    /** When the receiver saw the money arrive: a played request was paid only if this is set. */
    paidConfirmedAt: timestamp("paid_confirmed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("song_request_performance_idx").on(t.performanceId, t.status),
    index("song_request_device_recent_idx").on(t.deviceHash, t.createdAt),
    check("song_request_amounts_non_negative", sql`${t.amount} >= 0 and ${t.amountUsd} >= 0 and ${t.amountLocal} >= 0`),
  ],
).enableRLS();

export const queueItem = pgTable(
  "queue_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    performanceId: uuid("performance_id")
      .notNull()
      .references(() => performance.id, { onDelete: "cascade" }),
    songId: uuid("song_id")
      .notNull()
      .references(() => song.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    origin: queueOrigin("origin").notNull().default("setlist"),
    requestId: uuid("request_id").references(() => songRequest.id, { onDelete: "set null" }),
    state: queueState("state").notNull().default("queued"),
    /** When the item became the one playing: the stage timer counts from here. */
    startedAt: timestamp("started_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("queue_item_performance_position_idx").on(t.performanceId, t.position),
    // nextSong keeps exactly one song playing per show.
    uniqueIndex("queue_item_one_playing").on(t.performanceId).where(sql`${t.state} = 'playing'`),
  ],
).enableRLS();

export const vote = pgTable(
  "vote",
  {
    performanceId: uuid("performance_id")
      .notNull()
      .references(() => performance.id, { onDelete: "cascade" }),
    songId: uuid("song_id")
      .notNull()
      .references(() => song.id, { onDelete: "cascade" }),
    deviceHash: text("device_hash").notNull(),
    createdAt: createdAt(),
  },
  // One vote per song per show per device (docs/01, fairness rules).
  (t) => [uniqueIndex("vote_once_per_device").on(t.performanceId, t.songId, t.deviceHash)],
).enableRLS();
