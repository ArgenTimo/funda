// `pnpm db:seed` — idempotent seed of the local database: a second run adds nothing.
import { and, eq, isNull, sql } from "drizzle-orm";

import { createDb } from "../db/client";
import { account, artist, fxRate, payoutMethod, song, venue } from "../db/schema";
import { allModulesOn } from "../lib/modules";
import {
  FALLBACK_ADMIN_EMAIL,
  FICTIONAL_VENUES,
  OWNER_ARTIST,
  PLACEHOLDER_PAYOUT_METHOD,
  SEED_FX_RATES,
  PLACEHOLDER_SONGS,
  SAMPLE_VENUE_ADMIN,
} from "./lib/seed-data";
import { loadLocalEnv, requireEnv } from "./lib/load-env";

loadLocalEnv();
const hint = "Run `pnpm exec supabase start` and `pnpm env:local` first.";
const databaseUrl = requireEnv("DATABASE_URL", hint);
const supabaseUrl = requireEnv("NEXT_PUBLIC_SUPABASE_URL", hint);
const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY", hint);

const email = (process.env.SEED_ADMIN_EMAIL || FALLBACK_ADMIN_EMAIL).trim().toLowerCase();
if (!process.env.SEED_ADMIN_EMAIL) console.log(`db:seed: SEED_ADMIN_EMAIL is not set; the owner account uses ${email}.`);

const { db, close } = createDb(databaseUrl, { max: 1 });

async function ensureAuthUser(email: string): Promise<string> {
  const found = await db.execute<{ id: string }>(sql`select id from auth.users where lower(email) = ${email} limit 1`);
  if (found[0]) return found[0].id;
  // The Auth admin API directly: supabase-js needs Node 22's native WebSocket even for this call.
  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}`, "content-type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const body = (await response.json()) as { id?: string; msg?: string; message?: string };
  if (!response.ok || !body.id) throw new Error(`could not create the auth user (${response.status}): ${body.msg ?? body.message ?? "no id returned"}`);
  return body.id;
}

const added: string[] = [];

try {
  const userId = await ensureAuthUser(email);
  const venueUserId = await ensureAuthUser(SAMPLE_VENUE_ADMIN.email);

  await db.transaction(async (tx) => {
    const newAccount = await tx
      .insert(account)
      .values({ id: userId, email, role: "admin", modules: allModulesOn })
      .onConflictDoNothing()
      .returning({ id: account.id });
    if (newAccount.length) added.push("owner account (admin, all modules on)");

    const newArtist = await tx
      .insert(artist)
      .values({ accountId: userId, ...OWNER_ARTIST })
      .onConflictDoNothing({ target: artist.slug })
      .returning({ id: artist.id });
    if (newArtist.length) added.push(`artist ${OWNER_ARTIST.slug}`);
    // A database seeded before SEED_ADMIN_EMAIL was set: hand the artist to the real owner.
    if (email !== FALLBACK_ADMIN_EMAIL) {
      const moved = await tx
        .update(artist)
        .set({ accountId: userId })
        .where(
          and(
            eq(artist.slug, OWNER_ARTIST.slug),
            sql`${artist.accountId} in (select id from account where email = ${FALLBACK_ADMIN_EMAIL})`,
          ),
        )
        .returning({ id: artist.id });
      if (moved.length) added.push(`artist ${OWNER_ARTIST.slug} moved to ${email}`);
    }
    const [owner] = await tx.select({ id: artist.id }).from(artist).where(eq(artist.slug, OWNER_ARTIST.slug));
    if (!owner) throw new Error(`artist ${OWNER_ARTIST.slug} is missing after insert`);

    const [{ songs } = { songs: 0 }] = await tx
      .select({ songs: sql<number>`count(*)::int` })
      .from(song)
      .where(eq(song.artistId, owner.id));
    if (songs === 0) {
      await tx.insert(song).values(PLACEHOLDER_SONGS.map((s) => ({ ...s, artistId: owner.id })));
      added.push(`${PLACEHOLDER_SONGS.length} placeholder songs`);
    }

    const newVenues = await tx
      .insert(venue)
      .values(FICTIONAL_VENUES)
      .onConflictDoNothing({ target: venue.slug })
      .returning({ id: venue.id });
    if (newVenues.length) added.push(`${newVenues.length} fictional venues in Salta`);

    const existingMethod = await tx
      .select({ id: payoutMethod.id })
      .from(payoutMethod)
      .where(and(eq(payoutMethod.ownerKind, "artist"), eq(payoutMethod.ownerId, owner.id)))
      .limit(1);
    if (existingMethod.length === 0) {
      await tx.insert(payoutMethod).values({ ownerKind: "artist", ownerId: owner.id, ...PLACEHOLDER_PAYOUT_METHOD });
      added.push("placeholder payout method");
    }

    const newVenueAccount = await tx
      .insert(account)
      .values({ id: venueUserId, email: SAMPLE_VENUE_ADMIN.email, role: "venue_admin", modules: { venue_tips: true } })
      .onConflictDoNothing()
      .returning({ id: account.id });
    if (newVenueAccount.length) added.push(`venue admin ${SAMPLE_VENUE_ADMIN.email}`);
    // Only a venue nobody runs yet: the seed never takes a venue away from its admin.
    const claimed = await tx
      .update(venue)
      .set({ claimedByAccountId: venueUserId })
      .where(and(eq(venue.slug, SAMPLE_VENUE_ADMIN.venueSlug), isNull(venue.claimedByAccountId)))
      .returning({ id: venue.id });
    if (claimed[0]) {
      added.push(`${SAMPLE_VENUE_ADMIN.venueSlug} run by ${SAMPLE_VENUE_ADMIN.email}`);
      const venueMethod = await tx
        .select({ id: payoutMethod.id })
        .from(payoutMethod)
        .where(and(eq(payoutMethod.ownerKind, "venue"), eq(payoutMethod.ownerId, claimed[0].id)))
        .limit(1);
      if (venueMethod.length === 0) {
        await tx.insert(payoutMethod).values({ ownerKind: "venue", ownerId: claimed[0].id, ...SAMPLE_VENUE_ADMIN.payoutMethod });
        added.push("placeholder venue payout method");
      }
    }

    const [{ rates } = { rates: 0 }] = await tx.select({ rates: sql<number>`count(*)::int` }).from(fxRate);
    if (rates === 0) {
      await tx.insert(fxRate).values(SEED_FX_RATES.map((r) => ({ currency: r.currency, rateType: r.rateType, rateToUsd: r.rate, source: r.source })));
      added.push("exchange rates of 2026-10-18 (replaced by live ones after a day)");
    }
  });

  console.log(added.length ? `db:seed: added ${added.join("; ")}.` : "db:seed: nothing to add; the seed is already in place.");
} finally {
  await close();
}
