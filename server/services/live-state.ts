import { sql } from "drizzle-orm";

import type { Db } from "@/db/client";

// What a listener may know about a show, read from the public views only (CLAUDE.md rule 3, docs/02):
// the same payload goes to the Broadcast channel and, in step 5, to the live page's polling fallback.

export type PublicQueueEntry = { id: string; songId: string; title: string; originalArtist: string | null; origin: string; state: string };

export type PublicLiveState = {
  performanceId: string;
  status: string;
  payoutMode: string;
  current: PublicQueueEntry | null;
  queue: PublicQueueEntry[];
  /** Votes per song id tonight ("popular tonight"). */
  votes: Record<string, number>;
};

export async function getPublicLiveState(db: Db, performanceId: string): Promise<PublicLiveState | null> {
  const [show] = await db.execute<{ id: string; status: string; payout_mode: string }>(
    sql`select id, status, payout_mode from public_performance where id = ${performanceId}`,
  );
  if (!show) return null;
  const rows = await db.execute<{ id: string; song_id: string; title: string; original_artist: string | null; origin: string; state: string }>(sql`
    select q.id, q.song_id, s.title, s.original_artist, q.origin, q.state
    from public_queue q
    join public_song s on s.id = q.song_id
    where q.performance_id = ${performanceId} and q.state in ('queued', 'playing')
    order by q.position`);
  const counts = await db.execute<{ song_id: string; votes: number }>(sql`select song_id, votes from public_vote_count where performance_id = ${performanceId}`);
  const entries = [...rows].map((r) => ({ id: r.id, songId: r.song_id, title: r.title, originalArtist: r.original_artist, origin: r.origin, state: r.state }));
  const live = show.status === "live";
  return {
    performanceId: show.id,
    status: show.status,
    payoutMode: show.payout_mode,
    current: live ? (entries.find((e) => e.state === "playing") ?? null) : null,
    queue: live ? entries.filter((e) => e.state === "queued") : [],
    votes: live ? Object.fromEntries([...counts].map((c) => [c.song_id, c.votes])) : {},
  };
}
