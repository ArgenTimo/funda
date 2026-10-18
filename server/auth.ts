import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";

import { account, artist } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getDb } from "./db";
import type { Actor, ArtistActor } from "./services/actor";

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
    // Signed in, but the account is disabled, missing or not an artist: end the session and say so.
    redirect(`/${locale}/sign-in/no-access`);
  }
  return { ...actor, artistId: actor.artistId };
}
