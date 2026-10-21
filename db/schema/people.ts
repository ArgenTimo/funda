import { sql } from "drizzle-orm";
import { boolean, doublePrecision, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

import type { RateItem } from "@/lib/domain/rates";
import type { ModuleFlags } from "@/lib/modules";
import { accountRole, artistKind, ownerKind, payoutMethodType, theme, venueNoteStatus } from "./enums";

/** The artist's own list of rates (lib/domain/rates.ts) and a note for all of them. */
export type ArtistRates = {
  items?: RateItem[];
  note?: string;
};

export type Socials = Partial<Record<"instagram" | "tiktok" | "youtube" | "spotify" | "facebook" | "whatsapp" | "website", string>>;

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** One row per Supabase Auth user: artists, venue admins and the admin. Listeners have none. */
export const account = pgTable("account", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  role: accountRole("role").notNull().default("artist"),
  locale: text("locale"),
  theme: theme("theme").notNull().default("system"),
  modules: jsonb("modules").$type<ModuleFlags>().notNull().default({}),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  createdAt: createdAt(),
}).enableRLS();

export const artist = pgTable("artist", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => account.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  displayName: text("display_name").notNull(),
  tagline: text("tagline"),
  bio: text("bio"),
  photoUrl: text("photo_url"),
  videoUrl: text("video_url"),
  socials: jsonb("socials").$type<Socials>().notNull().default({}),
  accentColor: text("accent_color"),
  kind: artistKind("kind").notNull().default("bar"),
  termsText: text("terms_text"),
  rates: jsonb("rates").$type<ArtistRates>().notNull().default({}),
  visibleToVenues: boolean("visible_to_venues").notNull().default(false),
  createdAt: createdAt(),
}).enableRLS();

/** Can exist unclaimed (created by the admin) and be claimed by its owner later. */
export const venue = pgTable("venue", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  address: text("address"),
  city: text("city"),
  country: text("country"),
  claimedByAccountId: uuid("claimed_by_account_id").references(() => account.id, { onDelete: "set null" }),
  hasLiveMusic: boolean("has_live_music").notNull().default(true),
  logoUrl: text("logo_url"),
  accentColor: text("accent_color"),
  createdAt: createdAt(),
}).enableRLS();

/** Where a listener sends money. owner_id points at artist.id or venue.id, per owner_kind. */
export const payoutMethod = pgTable("payout_method", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerKind: ownerKind("owner_kind").notNull(),
  ownerId: uuid("owner_id").notNull(),
  type: payoutMethodType("type").notNull(),
  label: text("label").notNull(),
  value: text("value").notNull(),
  /** Whose account it is, when that is not the artist: a friend, the venue. */
  holderName: text("holder_name"),
  currency: text("currency").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  sort: integer("sort").notNull().default(0),
  createdAt: createdAt(),
}).enableRLS();

/** The artist's own "My venues" notes. */
export const artistVenueNote = pgTable(
  "artist_venue_note",
  {
    artistId: uuid("artist_id")
      .notNull()
      .references(() => artist.id, { onDelete: "cascade" }),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    status: venueNoteStatus("status").notNull().default("none"),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.artistId, t.venueId] })],
).enableRLS();
