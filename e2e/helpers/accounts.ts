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
