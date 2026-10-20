import { sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import type { Db } from "@/db/client";
import { tip, vote } from "@/db/schema";
import { isCurrency, type CurrencyCode } from "@/lib/domain/currency";
import { convertMinor, MAX_TIP_USD, type Rates } from "@/lib/domain/fx";
import { hasModule, normalizeModules } from "@/lib/modules";
import { PublicActionError } from "@/lib/public-action";
import { getRates } from "./fx";
import { reviewableShow } from "./listener-requests";
import { getPublicLiveState, type PublicLiveState } from "./live-state";

// What a listener sees and does on the live page (docs/01 "Listener — live page"). Every read here
// goes through the public views (CLAUDE.md rule 3); the writes are the listener's own rows.

export type PublicArtist = {
  id: string;
  slug: string;
  displayName: string;
  tagline: string | null;
  photoUrl: string | null;
  socials: Record<string, string>;
  modules: Record<string, boolean>;
};

/** `throughVenue`: the venue's account, tonight's money for the artist goes through it (docs/05). */
export type PublicPayoutMethod = {
  id: string;
  type: "mp_link" | "alias_cvu" | "paypal" | "other";
  label: string;
  value: string;
  currency: string;
  holderName: string | null;
  throughVenue: boolean;
};

export type LivePage = {
  artist: PublicArtist;
  state: PublicLiveState | null;
  nextShow: { startsAt: string; venueName: string | null } | null;
  songs: Array<{ id: string; title: string; originalArtist: string | null; requestable: boolean; minUsd: number | null }>;
  /** A show a listener may still review: playing now, or ended less than 12 hours ago. */
  reviewShowId: string | null;
  /** The show ended a moment ago: say so instead of "not playing". */
  justEnded: boolean;
  /** Where money goes tonight; empty means no tip option at all (docs/08). */
  payoutMethods: PublicPayoutMethod[];
  /** Units per USD, as strings (bigint does not cross into the page). */
  rates: Partial<Record<CurrencyCode, string>>;
};

export async function getPublicArtist(db: Db, slug: string): Promise<PublicArtist | null> {
  const [row] = await db.execute<{ id: string; slug: string; display_name: string; tagline: string | null; photo_url: string | null; socials: Record<string, string> | null; modules: unknown }>(
    sql`select id, slug, display_name, tagline, photo_url, socials, modules from public_artist where slug = ${slug}`,
  );
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    displayName: row.display_name,
    tagline: row.tagline,
    photoUrl: row.photo_url,
    socials: row.socials ?? {},
    modules: normalizeModules(row.modules),
  };
}

async function liveShow(db: Db, artistId: string) {
  const [row] = await db.execute<{ id: string; payout_mode: string; payout_venue_id: string | null }>(
    sql`select id, payout_mode, payout_venue_id from public_performance where artist_id = ${artistId} and status = 'live' limit 1`,
  );
  return row ?? null;
}

/** The artist's own details, or the venue's when tonight's money goes through the venue (docs/05). */
async function payoutMethodsFor(db: Db, artistId: string, show: { payout_mode: string; payout_venue_id: string | null } | null): Promise<PublicPayoutMethod[]> {
  const viaVenue = show?.payout_mode === "via_venue" && show.payout_venue_id;
  const rows = await db.execute<{ id: string; type: PublicPayoutMethod["type"]; label: string; value: string; currency: string; holder_name: string | null }>(
    viaVenue
      ? sql`select id, type, label, value, currency, holder_name from public_payout_methods where owner_kind = 'venue' and owner_id = ${show.payout_venue_id} order by sort`
      : sql`select id, type, label, value, currency, holder_name from public_payout_methods where owner_kind = 'artist' and owner_id = ${artistId} order by sort`,
  );
  return [...rows].map((r) => ({ id: r.id, type: r.type, label: r.label, value: r.value, currency: r.currency, holderName: r.holder_name, throughVenue: Boolean(viaVenue) }));
}

const ratesForPage = (rates: Rates) => Object.fromEntries(Object.entries(rates).map(([currency, rate]) => [currency, String(rate)])) as LivePage["rates"];

/** One load per request: the page and its metadata ask for the same data. */
export const getLivePageCached = cache((slug: string, db: Db) => getLivePage(db, slug, new Date()));

export async function getLivePage(db: Db, slug: string, now: Date): Promise<LivePage | null> {
  const artist = await getPublicArtist(db, slug);
  if (!artist || !hasModule(artist, "live")) return null;
  const show = await liveShow(db, artist.id);
  const [state, songs, next, methods, table] = await Promise.all([
    show ? getPublicLiveState(db, show.id) : Promise.resolve(null),
    db.execute<{ id: string; title: string; original_artist: string | null; requestable: boolean; min_request_amount_usd: number | null }>(
      sql`select id, title, original_artist, requestable, min_request_amount_usd from public_song where artist_id = ${artist.id} order by sort, title`,
    ),
    db.execute<{ starts_at: Date; venue_name: string | null }>(sql`
      select p.starts_at, v.name as venue_name from public_performance p left join public_venue v on v.id = p.venue_id
      where p.artist_id = ${artist.id} and p.status = 'scheduled' and p.starts_at >= ${now.toISOString()} order by p.starts_at limit 1`),
    // Paid requests need the details too, even with the case turned off.
    hasModule(artist, "tips") || hasModule(artist, "requests") ? payoutMethodsFor(db, artist.id, show) : Promise.resolve([]),
    getRates(db, now),
  ]);
  const reviewShowId = await reviewableShow(db, artist.id, now);
  const [upcoming] = next;
  return {
    artist,
    state,
    nextShow: upcoming ? { startsAt: new Date(upcoming.starts_at).toISOString(), venueName: upcoming.venue_name } : null,
    songs: [...songs].map((s) => ({
      id: s.id,
      title: s.title,
      originalArtist: s.original_artist,
      requestable: s.requestable,
      minUsd: s.min_request_amount_usd === null ? null : Number(s.min_request_amount_usd),
    })),
    reviewShowId,
    justEnded: !show && reviewShowId !== null,
    payoutMethods: methods,
    rates: ratesForPage(table.rates),
  };
}

/** A vote: advice for the artist (docs/01 fairness rules); one per song per show per device. */
export async function castVote(db: Db, performanceId: string, songId: string, deviceHash: string) {
  const [target] = await db.execute<{ ok: number }>(sql`
    select 1 as ok from public_performance p join public_song s on s.artist_id = p.artist_id
    join public_artist a on a.id = p.artist_id
    where p.id = ${performanceId} and p.status = 'live' and s.id = ${songId} and (a.modules ->> 'live')::boolean is true`);
  if (!target) throw new PublicActionError(404, "not_found");
  const inserted = await db.insert(vote).values({ performanceId, songId, deviceHash }).onConflictDoNothing().returning({ songId: vote.songId });
  if (inserted.length === 0) throw new PublicActionError(409, "already_voted");
  const state = await getPublicLiveState(db, performanceId);
  return { votes: state?.votes ?? {} };
}

export { MAX_TIP_USD };

const tipFields = {
  amount: z.number().int().min(0).max(1_000_000_000_00),
  currency: z.string().refine(isCurrency),
  comment: z.string().trim().max(300).optional(),
  contact: z.string().trim().max(120).optional(),
};

export const artistTipInput = z.object({ artistSlug: z.string().min(1).max(80), ...tipFields }).strict();

export const venueTipInput = z.object({ venueSlug: z.string().min(1).max(80), ...tipFields }).strict();

/** One endpoint for both cases (docs/04): the artist's, or the venue's own on `/v/[slug]/tip`. */
export const tipInput = z.union([artistTipInput, venueTipInput]);

type TipMoney = Pick<typeof tip.$inferInsert, "amount" | "currency" | "amountUsd" | "amountLocal" | "localCurrency" | "fxFetchedAt" | "comment" | "contact">;

/**
 * What a tip was worth when it was sent, in USD and in the receiving method's currency (docs/05). A
 * tip of 0 is a message and needs words.
 */
export async function priceTip(db: Db, input: z.infer<typeof artistTipInput> | z.infer<typeof venueTipInput>, methods: PublicPayoutMethod[], now: Date): Promise<TipMoney> {
  if (methods.length === 0) throw new PublicActionError(409, "no_payout");
  if (input.amount === 0 && !input.comment) throw new PublicActionError(400, "empty_message");
  const currency = input.currency as CurrencyCode;
  // The same rule as the case on the page: the first method with a currency Funda knows.
  const local = (methods.find((m) => isCurrency(m.currency))?.currency ?? currency) as CurrencyCode;
  const table = await getRates(db, now);
  const amountUsd = convertMinor(input.amount, currency, "USD", table.rates);
  const amountLocal = convertMinor(input.amount, currency, local, table.rates);
  if (amountUsd === null || amountLocal === null) throw new PublicActionError(503, "fx_unavailable");
  if (amountUsd > MAX_TIP_USD) throw new PublicActionError(400, "too_much");
  return {
    amount: input.amount,
    currency,
    amountUsd,
    amountLocal,
    localCurrency: local,
    fxFetchedAt: table.fetchedAt,
    comment: input.comment || null,
    contact: input.contact || null,
  };
}

/** "I sent it" (docs/05): the tip is recorded as `claimed` for the artist, who confirms it later. */
export async function createTip(db: Db, input: z.infer<typeof artistTipInput>, deviceHash: string, now: Date) {
  const artist = await getPublicArtist(db, input.artistSlug);
  if (!artist || !hasModule(artist, "tips")) throw new PublicActionError(404, "not_found");
  // The show playing now, if any: a page opened before the show ended still tips the artist.
  const show = await liveShow(db, artist.id);
  const methods = await payoutMethodsFor(db, artist.id, show);
  const priced = await priceTip(db, input, methods, now);
  const viaVenue = show?.payout_mode === "via_venue" && show.payout_venue_id;
  await db.insert(tip).values({
    performanceId: show?.id ?? null,
    receiverKind: viaVenue ? "venue_for_artist" : "artist",
    artistId: artist.id,
    venueId: viaVenue ? show.payout_venue_id : null,
    ...priced,
    deviceHash,
  });
  // Nothing about the row goes back: the page only needs to know it was taken.
  return { ok: true };
}

export type { PublicLiveState };
export { getPublicLiveState };
