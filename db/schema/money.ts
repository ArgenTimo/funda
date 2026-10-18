import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { account, artist, venue } from "./people";
import { moneyColumns, performance } from "./shows";
import { settlementStatus, tipReceiverKind, tipStatus } from "./enums";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** A message without money is a tip with amount 0 (docs/03). */
export const tip = pgTable(
  "tip",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    performanceId: uuid("performance_id").references(() => performance.id, { onDelete: "set null" }),
    receiverKind: tipReceiverKind("receiver_kind").notNull(),
    // Money history: an artist or venue with tips is disabled, not deleted.
    artistId: uuid("artist_id").references(() => artist.id, { onDelete: "restrict" }),
    venueId: uuid("venue_id").references(() => venue.id, { onDelete: "restrict" }),
    ...moneyColumns(),
    comment: text("comment"),
    contact: text("contact"),
    deviceHash: text("device_hash").notNull(),
    status: tipStatus("status").notNull().default("claimed"),
    confirmedByAccountId: uuid("confirmed_by_account_id").references(() => account.id, { onDelete: "set null" }),
    showPublicly: boolean("show_publicly").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("tip_performance_idx").on(t.performanceId, t.status),
    index("tip_device_recent_idx").on(t.deviceHash, t.createdAt),
    check("tip_amounts_non_negative", sql`${t.amount} >= 0 and ${t.amountUsd} >= 0 and ${t.amountLocal} >= 0`),
    // The receiver decides which ids must be present (docs/05, payout modes).
    check(
      "tip_receiver_ids",
      sql`(${t.receiverKind} = 'artist' and ${t.artistId} is not null)
       or (${t.receiverKind} = 'venue_for_artist' and ${t.artistId} is not null and ${t.venueId} is not null)
       or (${t.receiverKind} = 'venue' and ${t.venueId} is not null)`,
    ),
  ],
).enableRLS();

/** "Venue owes artist" for a via_venue show: one ledger per currency per show (docs/08). */
export const settlement = pgTable(
  "settlement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    performanceId: uuid("performance_id")
      .notNull()
      .references(() => performance.id, { onDelete: "cascade" }),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "restrict" }),
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    /** Minor units of `currency`. */
    totalLocal: bigint("total_local", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    status: settlementStatus("status").notNull().default("open"),
    paidOutAt: timestamp("paid_out_at", { withTimezone: true }),
    artistConfirmedAt: timestamp("artist_confirmed_at", { withTimezone: true }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("settlement_one_per_currency").on(t.performanceId, t.currency),
    check("settlement_total_non_negative", sql`${t.totalLocal} >= 0`),
  ],
).enableRLS();

/** Daily FX cache (docs/05, docs/08): rate type and source are kept with every rate. */
export const fxRate = pgTable(
  "fx_rate",
  {
    currency: text("currency").notNull(),
    rateType: text("rate_type").notNull(),
    /** Units of `currency` per 1 USD. */
    rateToUsd: numeric("rate_to_usd", { precision: 20, scale: 8 }).notNull(),
    source: text("source").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.currency, t.rateType, t.fetchedAt] })],
).enableRLS();
