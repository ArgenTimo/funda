import { randomBytes } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { shortLink } from "@/db/schema";
import { ARTIST_TARGET_MODULE, newCode, targetPath, type ArtistShortLinkTarget, type ShortLinkTarget } from "@/lib/domain/short-link";
import { hasModule } from "@/lib/modules";
import type { ArtistActor, VenueActor } from "./actor";

// Short QR links (docs/03 `short_link`, docs/04 `/q/[code]`). A link is made the first time its owner
// opens the QR page and never changes afterwards: the printed card keeps working while the page it
// opens may move.

/** The code for one destination, made on first use. Two tabs opening the page at once get one code. */
async function ensure(db: Db, kind: ShortLinkTarget, targetId: string, createdBy: string): Promise<string> {
  const existing = () =>
    db
      .select({ code: shortLink.code })
      .from(shortLink)
      .where(and(eq(shortLink.targetKind, kind), eq(shortLink.targetId, targetId)))
      .then(([row]) => row?.code);
  const found = await existing();
  if (found) return found;
  for (let attempt = 0; attempt < 5; attempt++) {
    // A clash on the code itself (one in tens of billions) also lands here and simply tries again.
    await db.insert(shortLink).values({ code: newCode(randomBytes), targetKind: kind, targetId, createdBy }).onConflictDoNothing();
    const code = await existing();
    if (code) return code;
  }
  throw new Error("could not make a short link");
}

export type ArtistShortLink = { kind: ArtistShortLinkTarget; code: string };

/** The artist's codes, one for each page whose module is on, in the order the QR page shows them. */
export async function artistShortLinks(db: Db, actor: ArtistActor): Promise<ArtistShortLink[]> {
  const kinds = (Object.keys(ARTIST_TARGET_MODULE) as ArtistShortLinkTarget[]).filter((kind) => hasModule(actor, ARTIST_TARGET_MODULE[kind]));
  const links: ArtistShortLink[] = [];
  for (const kind of kinds) links.push({ kind, code: await ensure(db, kind, actor.artistId, actor.accountId) });
  return links;
}

/** The code for the venue's own tip page. */
export function venueTipShortLink(db: Db, actor: VenueActor): Promise<string> {
  return ensure(db, "venue_tip", actor.venueId, actor.accountId);
}

/**
 * Where a code leads, read through the public views only: an artist or venue that a stranger cannot
 * see has no destination either. Null for an unknown code.
 */
export async function resolveShortLink(db: Db, code: string): Promise<string | null> {
  const [row] = await db.execute<{ kind: ShortLinkTarget; slug: string | null }>(sql`
    select s.target_kind as kind, coalesce(a.slug, v.slug) as slug
    from short_link s
    left join public_artist a on s.target_kind <> 'venue_tip' and a.id = s.target_id
    left join public_venue v on s.target_kind = 'venue_tip' and v.id = s.target_id
    where s.code = ${code}`);
  return row?.slug ? targetPath(row.kind, row.slug) : null;
}
