// A test artist with a show in progress, as stage mode would leave it (docs/07 step 5 needs a live
// show to listen to). Uses the real stage services, so the queue and the public state are genuine.
import type postgres from "postgres";

import { createDb } from "../../db/client";
import { broadcastLiveState } from "../../server/realtime/broadcast";
import type { ArtistActor } from "../../server/services/actor";
import * as stage from "../../server/services/stage";
import type { TestArtist } from "./accounts";
import { env } from "./env";
import { insertSongs } from "./listener-rows";

export const actorOf = (a: TestArtist): ArtistActor => ({ accountId: a.accountId, artistId: a.artistId, role: "artist", modules: { live: true }, locale: null, theme: "system" });

export async function setUpLiveArtist(
  sql: postgres.Sql,
  artist: TestArtist,
  options: { titles: string[]; lyrics: (title: string) => string; modules?: Record<string, boolean>; payout?: { value: string; holder?: string; currency?: string } | null },
) {
  await sql`update account set modules = ${sql.json(options.modules ?? { live: true, tips: true })} where id = ${artist.accountId}`;
  const songs = await insertSongs(sql, artist.artistId, options.titles, options.lyrics);
  if (options.payout !== null) {
    const payout = options.payout ?? { value: "ana.guitarra", holder: "Ana Pérez" };
    await sql`insert into payout_method (owner_kind, owner_id, type, label, value, holder_name, currency)
              values ('artist', ${artist.artistId}, 'alias_cvu', '', ${payout.value}, ${payout.holder ?? null}, ${payout.currency ?? "ARS"})`;
  }
  return songs;
}

/** Start a show now and play the first song; returns the show id and a way to press Next. */
export async function startLiveShow(artist: TestArtist) {
  const handle = createDb(env.databaseUrl, { max: 1 });
  const form = new FormData();
  form.set("payoutMode", "artist_direct");
  const actor = actorOf(artist);
  const showId = await stage.startShow(handle.db, actor, form, new Date());
  await stage.advance(handle.db, actor, showId, "next", new Date());
  return {
    showId,
    async next() {
      await stage.advance(handle.db, actor, showId, "next", new Date());
      await broadcastLiveState(handle.db, showId);
    },
    async end() {
      await stage.endShow(handle.db, actor, showId, new Date());
      await broadcastLiveState(handle.db, showId);
    },
    close: () => handle.close(),
  };
}
