import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { song } from "@/db/schema";
import type { ArtistActor } from "./actor";
import { NotFoundError } from "./actor";
import { amountIn, checkbox, durationSeconds, optionalText, optionalUrl, parseForm, requiredText, uuid } from "./forms";

// The repertoire, including the private lyrics and chords (CLAUDE.md rule 3): every query here is
// scoped to the signed-in artist and serves only the dashboard and the stage.

export async function listSongs(db: Db, actor: ArtistActor) {
  return db
    .select({ id: song.id, title: song.title, originalArtist: song.originalArtist, key: song.key, durationSec: song.durationSec, requestable: song.requestable, archivedAt: song.archivedAt, sort: song.sort })
    .from(song)
    .where(eq(song.artistId, actor.artistId))
    .orderBy(asc(song.sort), asc(song.title));
}

export async function getSong(db: Db, actor: ArtistActor, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("song");
  const [row] = await db.select().from(song).where(and(eq(song.id, id), eq(song.artistId, actor.artistId)));
  if (!row) throw new NotFoundError("song");
  return row;
}

const songSchema = z.object({
  title: requiredText(200),
  originalArtist: optionalText(200),
  key: optionalText(12),
  duration: durationSeconds,
  lyricsChords: optionalText(50_000),
  spotifyUrl: optionalUrl,
  requestable: checkbox,
  minRequestAmountUsd: z.string().optional(),
});

function parseSong(form: FormData) {
  const input = parseForm(songSchema, form);
  return {
    title: input.title,
    originalArtist: input.originalArtist,
    key: input.key,
    durationSec: input.duration,
    lyricsChords: input.lyricsChords,
    spotifyUrl: input.spotifyUrl,
    requestable: input.requestable,
    minRequestAmountUsd: amountIn("USD", input.minRequestAmountUsd, "minRequestAmountUsd"),
  };
}

export async function createSong(db: Db, actor: ArtistActor, form: FormData): Promise<string> {
  const values = parseSong(form);
  const [{ next } = { next: 1 }] = await db
    .select({ next: sql<number>`coalesce(max(${song.sort}), 0)::int + 1` })
    .from(song)
    .where(eq(song.artistId, actor.artistId));
  const [row] = await db.insert(song).values({ ...values, artistId: actor.artistId, sort: next }).returning({ id: song.id });
  return row!.id;
}

async function updateOwned(db: Db, actor: ArtistActor, id: string, values: Partial<typeof song.$inferInsert>) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("song");
  const rows = await db
    .update(song)
    .set(values)
    .where(and(eq(song.id, id), eq(song.artistId, actor.artistId)))
    .returning({ id: song.id });
  if (rows.length === 0) throw new NotFoundError("song");
}

export async function updateSong(db: Db, actor: ArtistActor, id: string, form: FormData) {
  await updateOwned(db, actor, id, parseSong(form));
}

/** Requests and votes may point at a song, so it is archived rather than deleted. */
export async function archiveSong(db: Db, actor: ArtistActor, id: string) {
  await updateOwned(db, actor, id, { archivedAt: new Date() });
}

export async function restoreSong(db: Db, actor: ArtistActor, id: string) {
  await updateOwned(db, actor, id, { archivedAt: null });
}

/** Swap with the neighbour above or below among the artist's active songs. */
export async function moveSong(db: Db, actor: ArtistActor, id: string, direction: "up" | "down") {
  await db.transaction(async (tx) => {
    const songs = await tx
      .select({ id: song.id, sort: song.sort })
      .from(song)
      .where(and(eq(song.artistId, actor.artistId), isNull(song.archivedAt)))
      .orderBy(asc(song.sort), asc(song.title))
      .for("update");
    const index = songs.findIndex((s) => s.id === id);
    if (index === -1) throw new NotFoundError("song");
    const other = songs[direction === "up" ? index - 1 : index + 1];
    if (!other) return;
    // Renumber the whole list so equal sort values cannot make a swap a no-op.
    const order = songs.map((s) => s.id);
    [order[index], order[songs.indexOf(other)]] = [other.id, id];
    for (const [i, songId] of order.entries()) await tx.update(song).set({ sort: i + 1 }).where(eq(song.id, songId));
  });
}

export async function countArchived(db: Db, actor: ArtistActor) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(song)
    .where(and(eq(song.artistId, actor.artistId), isNotNull(song.archivedAt)));
  return row?.n ?? 0;
}
