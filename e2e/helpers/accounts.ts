// Test accounts on the local stack: an Auth user, an account row and an artist, removed afterwards.
import { randomUUID } from "node:crypto";
import postgres from "postgres";

import { env } from "./env";

export type TestArtist = { email: string; accountId: string; artistId: string; slug: string };

export async function createTestArtist(sql: postgres.Sql, label: string): Promise<TestArtist> {
  const suffix = randomUUID().slice(0, 8);
  const email = `e2e-${label}-${suffix}@funda.example`;
  const response = await fetch(`${env.supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: env.serviceRoleKey, authorization: `Bearer ${env.serviceRoleKey}`, "content-type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const user = (await response.json()) as { id?: string };
  if (!response.ok || !user.id) throw new Error(`could not create auth user (${response.status})`);
  await sql`insert into account (id, email, role, modules) values (${user.id}, ${email}, 'artist', '{}')`;
  const slug = `e2e-${label}-${suffix}`;
  const [artist] = await sql`insert into artist (account_id, slug, display_name) values (${user.id}, ${slug}, ${`E2E ${label}`}) returning id`;
  return { email, accountId: user.id, artistId: artist!.id as string, slug };
}

/** Deleting the Auth user cascades to account, artist and everything the artist owns. */
export async function deleteTestArtist(sql: postgres.Sql, artist: TestArtist) {
  // Tips keep money history and refuse a cascade; test tips go first.
  await sql`delete from tip where artist_id = ${artist.artistId}`;
  await sql`delete from performance where artist_id = ${artist.artistId}`;
  await fetch(`${env.supabaseUrl}/auth/v1/admin/users/${artist.accountId}`, {
    method: "DELETE",
    headers: { apikey: env.serviceRoleKey, authorization: `Bearer ${env.serviceRoleKey}` },
  });
}

export type TestVenue = { email: string; accountId: string; venueId: string; slug: string; name: string };

/** A venue admin running a venue of their own (docs/05: the venue side of a show "through the venue"). */
export async function createTestVenue(sql: postgres.Sql, label: string): Promise<TestVenue> {
  const suffix = randomUUID().slice(0, 8);
  const email = `e2e-venue-${label}-${suffix}@funda.example`;
  const response = await fetch(`${env.supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: env.serviceRoleKey, authorization: `Bearer ${env.serviceRoleKey}`, "content-type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const user = (await response.json()) as { id?: string };
  if (!response.ok || !user.id) throw new Error(`could not create auth user (${response.status})`);
  await sql`insert into account (id, email, role, modules) values (${user.id}, ${email}, 'venue_admin', '{}')`;
  const slug = `e2e-venue-${label}-${suffix}`;
  const name = `E2E Venue ${label} ${suffix}`;
  const [venue] = await sql`insert into venue (slug, name, city, country, claimed_by_account_id) values (${slug}, ${name}, 'Salta', 'AR', ${user.id}) returning id`;
  return { email, accountId: user.id, venueId: venue!.id as string, slug, name };
}

/** The venue's money rows first (they refuse a cascade), then the venue and its Auth user. */
export async function deleteTestVenue(sql: postgres.Sql, venue: TestVenue) {
  await sql`delete from settlement where venue_id = ${venue.venueId}`;
  await sql`delete from tip where venue_id = ${venue.venueId}`;
  await sql`update performance set venue_id = null, payout_venue_id = null where venue_id = ${venue.venueId} or payout_venue_id = ${venue.venueId}`;
  await sql`delete from payout_method where owner_kind = 'venue' and owner_id = ${venue.venueId}`;
  await sql`delete from venue where id = ${venue.venueId}`;
  await fetch(`${env.supabaseUrl}/auth/v1/admin/users/${venue.accountId}`, {
    method: "DELETE",
    headers: { apikey: env.serviceRoleKey, authorization: `Bearer ${env.serviceRoleKey}` },
  });
}
