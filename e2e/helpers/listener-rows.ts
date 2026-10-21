// Rows a listener would create through the public pipeline (step 5), written straight into the local
// database so stage mode can be tested before the live page exists.
import { randomUUID } from "node:crypto";

import type postgres from "postgres";

export async function insertRequest(sql: postgres.Sql, performanceId: string, songId: string, fields: { amount?: number; status?: string; comment?: string } = {}) {
  const amount = fields.amount ?? 300;
  const [row] = await sql`
    insert into song_request (performance_id, song_id, amount, currency, amount_usd, amount_local, local_currency,
                              comment, device_hash, status_token_hash, status)
    values (${performanceId}, ${songId}, ${amount}, 'USD', ${amount}, ${amount * 1200}, 'ARS',
            ${fields.comment ?? null}, ${`e2e-${randomUUID()}`}, ${`e2e-${randomUUID()}`}, ${fields.status ?? "pending"})
    returning id`;
  return row!.id as string;
}

export async function insertTip(sql: postgres.Sql, artistId: string, performanceId: string | null, fields: { amount?: number; comment?: string } = {}) {
  const amount = fields.amount ?? 500;
  const [row] = await sql`
    insert into tip (performance_id, receiver_kind, artist_id, amount, currency, amount_usd, amount_local, local_currency,
                     comment, device_hash)
    values (${performanceId}, 'artist', ${artistId}, ${amount}, 'USD', ${amount}, ${amount * 1200}, 'ARS',
            ${fields.comment ?? null}, ${`e2e-${randomUUID()}`})
    returning id`;
  return row!.id as string;
}

export async function insertSongs(sql: postgres.Sql, artistId: string, titles: string[], lyrics: (title: string) => string) {
  const rows = await sql`
    insert into song ${sql(titles.map((title, i) => ({ artist_id: artistId, title, sort: i + 1, duration_sec: 200, lyrics_chords: lyrics(title) })))}
    returning id, title`;
  const byTitle = new Map(rows.map((r) => [r.title as string, r.id as string]));
  return titles.map((title) => byTitle.get(title)!);
}
