import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";

import { account, artist, venue } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getDb } from "./db";
import type { Actor, ArtistActor, VenueActor } from "./services/actor";

type Session = { signedIn: boolean; actor: Actor | null };

// One Auth check per request, however many layouts and pages ask.
const getSession = cache(async (): Promise<Session> => {
  const supabase = await createSupabaseServerClient();
  // getUser() asks the Auth server, so a revoked session is not trusted from its cookie alone.
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { signedIn: false, actor: null };

  const [row] = await getDb()
    .select({
      accountId: account.id,
      role: account.role,
      modules: account.modules,
      locale: account.locale,
      theme: account.theme,
      artistId: artist.id,
    })
    .from(account)
    .leftJoin(artist, eq(artist.accountId, account.id))
    .where(and(eq(account.id, data.user.id), isNull(account.disabledAt)))
    .limit(1);
  return { signedIn: true, actor: row ?? null };
});

/** The signed-in person with a live account, or null. Listeners never have one (CLAUDE.md rule 2). */
export async function getActor(): Promise<Actor | null> {
  return (await getSession()).actor;
}

/** For dashboard pages and actions: an artist account, or a redirect to sign-in. */
export async function requireArtist(locale: string): Promise<ArtistActor> {
  const { signedIn, actor } = await getSession();
  if (!signedIn) redirect(`/${locale}/sign-in`);
  if (!actor?.artistId) {
    // A venue admin following the sign-in link lands on the venue's own dashboard.
    if (actor && (await venueOf(actor))) redirect(`/${locale}/venue`);
    // Signed in, but the account is disabled, missing or not an artist: end the session and say so.
    redirect(`/${locale}/sign-in/no-access`);
  }
  return { ...actor, artistId: actor.artistId };
}

/** The venue an account runs: the first it claimed, by name (one per account in v0.1). */
export const venueOf = cache(async (actor: Actor) => {
  const [row] = await getDb()
    .select({ id: venue.id, name: venue.name, slug: venue.slug })
    .from(venue)
    .where(eq(venue.claimedByAccountId, actor.accountId))
    .orderBy(venue.name)
    .limit(1);
  return row ?? null;
});

/** For venue pages and actions: an account that runs a venue, or a redirect to sign-in. */
export async function requireVenue(locale: string): Promise<VenueActor> {
  const { signedIn, actor } = await getSession();
  if (!signedIn) redirect(`/${locale}/sign-in`);
  const found = actor ? await venueOf(actor) : null;
  if (!actor || !found) redirect(`/${locale}/sign-in/no-access`);
  return { ...actor, venueId: found.id, venueName: found.name, venueSlug: found.slug };
}
