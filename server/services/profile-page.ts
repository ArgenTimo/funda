import { sql } from "drizzle-orm";
import { cache } from "react";

import type { Db } from "@/db/client";
import { socialLinks, type SocialLink } from "@/lib/domain/socials";
import { hasModule, normalizeModules } from "@/lib/modules";

// The artist's public profile (docs/01 "About the artist", docs/04 `/a/[slug]`): who they are, where
// to hear them next, what people said. Read only through the public views (CLAUDE.md rule 3). Rates
// and terms are for bars and never reach this page (docs/08, owner 2026-10-19).

export type ProfileShow = { id: string; startsAt: string; live: boolean; venueName: string | null; venueCity: string | null; venueAddress: string | null };
export type ProfileReview = { id: string; rating: number; text: string; fromVenue: boolean; createdAt: string };
export type PublicReviews = { count: number; average: number | null; latest: ProfileReview[] };

export type ProfilePage = {
  artist: {
    slug: string;
    displayName: string;
    tagline: string | null;
    bio: string | null;
    photoUrl: string | null;
    videoUrl: string | null;
    accentColor: string | null;
    socials: SocialLink[];
  };
  /** The live page is worth a link only while the artist is playing and has it on. */
  liveNow: boolean;
  /** "Invite to your event" leads to the event form only while that module is on. */
  events: boolean;
  shows: ProfileShow[];
  reviews: PublicReviews;
};

export const PROFILE_SHOWS = 8;
export const PROFILE_REVIEWS = 6;
/** A show without an end time still counts as on for this long after it starts. */
const OPEN_ENDED_SHOW = "4 hours";

export const httpsOnly = (url: string | null) => (url && /^https:\/\/[^\s]+$/.test(url) ? url : null);

export async function getProfilePage(db: Db, slug: string, now: Date): Promise<ProfilePage | null> {
  const [row] = await db.execute<{
    id: string;
    slug: string;
    display_name: string;
    tagline: string | null;
    bio: string | null;
    photo_url: string | null;
    video_url: string | null;
    accent_color: string | null;
    socials: Record<string, string> | null;
    modules: unknown;
  }>(sql`select id, slug, display_name, tagline, bio, photo_url, video_url, accent_color, socials, modules from public_artist where slug = ${slug}`);
  if (!row) return null;
  const modules = normalizeModules(row.modules);
  if (!hasModule({ modules }, "artist_profile")) return null;

  const at = now.toISOString();
  const [shows, reviews] = await Promise.all([
    db.execute<{ id: string; starts_at: Date; status: string; venue_name: string | null; venue_city: string | null; venue_address: string | null }>(sql`
      select p.id, p.starts_at, p.status, v.name as venue_name, v.city as venue_city, v.address as venue_address
      from public_performance p left join public_venue v on v.id = p.venue_id
      where p.artist_id = ${row.id}
        and (p.status = 'live' or (p.status = 'scheduled' and coalesce(p.ends_at, p.starts_at + ${OPEN_ENDED_SHOW}::interval) >= ${at}))
      order by p.status = 'live' desc, p.starts_at
      limit ${PROFILE_SHOWS}`),
    getPublicReviews(db, row.id),
  ]);

  return {
    artist: {
      slug: row.slug,
      displayName: row.display_name,
      tagline: row.tagline,
      bio: row.bio,
      photoUrl: httpsOnly(row.photo_url),
      videoUrl: httpsOnly(row.video_url),
      accentColor: row.accent_color && /^#[0-9a-f]{6}$/i.test(row.accent_color) ? row.accent_color : null,
      socials: socialLinks(row.socials ?? {}),
    },
    liveNow: hasModule({ modules }, "live") && shows.some((s) => s.status === "live"),
    events: hasModule({ modules }, "events"),
    shows: [...shows].map((s) => ({
      id: s.id,
      startsAt: new Date(s.starts_at).toISOString(),
      live: s.status === "live",
      venueName: s.venue_name,
      venueCity: s.venue_city,
      venueAddress: s.venue_address,
    })),
    reviews,
  };
}

/** Average and count over every visible review; the newest few with words (docs/08). */
export async function getPublicReviews(db: Db, artistId: string): Promise<PublicReviews> {
  const [summary, latest] = await Promise.all([
    db.execute<{ count: number; average: string | null }>(sql`
      select count(*)::int as count, round(avg(rating), 1)::text as average from public_reviews where artist_id = ${artistId}`),
    db.execute<{ id: string; rating: number; text: string; author_kind: string; created_at: Date }>(sql`
      select id, rating, text, author_kind, created_at from public_reviews
      where artist_id = ${artistId} and coalesce(btrim(text), '') <> ''
      order by created_at desc limit ${PROFILE_REVIEWS}`),
  ]);
  const [counts] = summary;
  return {
    count: counts?.count ?? 0,
    average: counts?.average ? Number(counts.average) : null,
    latest: [...latest].map((r) => ({ id: r.id, rating: r.rating, text: r.text.trim(), fromVenue: r.author_kind === "venue", createdAt: new Date(r.created_at).toISOString() })),
  };
}

/** One load per request: the page and its metadata ask for the same data. */
export const getProfilePageCached = cache((slug: string, db: Db) => getProfilePage(db, slug, new Date()));
