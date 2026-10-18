import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";

import { account, artist } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getDb } from "./db";
import type { Actor, ArtistActor } from "./services/actor";

/** The signed-in person, or null. Listeners never have one (CLAUDE.md rule 2). */
export async function getActor(): Promise<Actor | null> {
  const supabase = await createSupabaseServerClient();
  // getUser() asks the Auth server, so a revoked session is not trusted from its cookie alone.
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;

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
  return row ?? null;
}

/** For dashboard pages and actions: an artist account, or a redirect to sign-in. */
export async function requireArtist(locale: string): Promise<ArtistActor> {
  const actor = await getActor();
  if (!actor) redirect(`/${locale}/sign-in`);
  if (!actor.artistId) redirect(`/${locale}/sign-in?error=no_access`);
  return { ...actor, artistId: actor.artistId };
}
