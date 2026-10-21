// The show's queue (docs/01 stage mode): the artist always decides the order; nothing reorders it on
// its own. Pure planning functions — the stage service applies the plan in one transaction.

export const queueStates = ["queued", "playing", "played", "skipped"] as const;
export type QueueState = (typeof queueStates)[number];

export type QueueEntry = { id: string; position: number; state: QueueState };

/** Items still to play, in the artist's order. */
export function upcoming<T extends QueueEntry>(items: readonly T[]): T[] {
  return items.filter((item) => item.state === "queued").sort((a, b) => a.position - b.position);
}

export function playing<T extends QueueEntry>(items: readonly T[]): T | undefined {
  return items.find((item) => item.state === "playing");
}

export type AdvancePlan = {
  /** The song that was playing and how it ends: played (Next) or skipped (Skip). */
  finish: { id: string; state: "played" | "skipped" } | null;
  /** The item that starts playing, or null when the queue is empty. */
  start: string | null;
};

/** Next finishes the current song as played, Skip as skipped; either way the first queued item starts. */
export function planAdvance(items: readonly QueueEntry[], mode: "next" | "skip"): AdvancePlan {
  const current = playing(items);
  const [first] = upcoming(items);
  return {
    finish: current ? { id: current.id, state: mode === "next" ? "played" : "skipped" } : null,
    start: first?.id ?? null,
  };
}

/** Swap an upcoming item with its neighbour; returns the two new positions, or null at an end. */
export function planMove(items: readonly QueueEntry[], id: string, direction: "up" | "down"): Array<{ id: string; position: number }> | null {
  const list = upcoming(items);
  const from = list.findIndex((item) => item.id === id);
  if (from < 0) return null;
  const to = direction === "up" ? from - 1 : from + 1;
  const other = list[to];
  if (!other) return null;
  const self = list[from]!;
  return [
    { id: self.id, position: other.position },
    { id: other.id, position: self.position },
  ];
}

/** Put an upcoming item first in line, right after the song playing now. */
export function planPlayNext(items: readonly QueueEntry[], id: string): Array<{ id: string; position: number }> | null {
  const list = upcoming(items);
  const index = list.findIndex((item) => item.id === id);
  if (index <= 0) return null;
  const firstPosition = list[0]!.position;
  return [{ id, position: firstPosition - 1 }];
}

/** The position after every item of the show. */
export function nextPosition(items: readonly QueueEntry[]): number {
  return items.reduce((max, item) => Math.max(max, item.position), 0) + 1;
}
