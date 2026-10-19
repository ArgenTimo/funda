import { describe, expect, it } from "vitest";

import { nextPosition, planAdvance, planMove, planPlayNext, upcoming, type QueueEntry } from "./queue";

const q = (id: string, position: number, state: QueueEntry["state"] = "queued"): QueueEntry => ({ id, position, state });

describe("planAdvance", () => {
  it("Next ends the current song as played and starts the first queued one", () => {
    const items = [q("a", 1, "played"), q("b", 2, "playing"), q("d", 4), q("c", 3)];
    expect(planAdvance(items, "next")).toEqual({ finish: { id: "b", state: "played" }, start: "c" });
  });

  it("Skip ends the current song as skipped", () => {
    expect(planAdvance([q("b", 2, "playing"), q("c", 3)], "skip")).toEqual({ finish: { id: "b", state: "skipped" }, start: "c" });
  });

  it("starts the first song when nothing plays yet", () => {
    expect(planAdvance([q("a", 1), q("b", 2)], "next")).toEqual({ finish: null, start: "a" });
  });

  it("finishes the last song and starts nothing when the queue is empty", () => {
    expect(planAdvance([q("a", 1, "playing")], "next")).toEqual({ finish: { id: "a", state: "played" }, start: null });
    expect(planAdvance([], "next")).toEqual({ finish: null, start: null });
  });
});

describe("planMove", () => {
  const items = [q("x", 1, "playing"), q("a", 2), q("b", 5), q("c", 9), q("old", 3, "played")];

  it("swaps positions with the neighbour among upcoming items only", () => {
    expect(planMove(items, "b", "up")).toEqual([
      { id: "b", position: 2 },
      { id: "a", position: 5 },
    ]);
    expect(planMove(items, "b", "down")).toEqual([
      { id: "b", position: 9 },
      { id: "c", position: 5 },
    ]);
  });

  it("does nothing at the ends, for the playing song or for unknown ids", () => {
    expect(planMove(items, "a", "up")).toBeNull();
    expect(planMove(items, "c", "down")).toBeNull();
    expect(planMove(items, "x", "down")).toBeNull();
    expect(planMove(items, "nope", "up")).toBeNull();
  });
});

describe("planPlayNext", () => {
  it("puts the item ahead of every upcoming one", () => {
    const items = [q("a", 2), q("b", 5), q("c", 9)];
    const plan = planPlayNext(items, "c");
    expect(plan).toEqual([{ id: "c", position: 1 }]);
    const after = items.map((item) => ({ ...item, position: plan!.find((p) => p.id === item.id)?.position ?? item.position }));
    expect(upcoming(after).map((i) => i.id)).toEqual(["c", "a", "b"]);
  });

  it("does nothing for the first one or an unknown id", () => {
    expect(planPlayNext([q("a", 2), q("b", 5)], "a")).toBeNull();
    expect(planPlayNext([q("a", 2)], "z")).toBeNull();
  });
});

describe("nextPosition", () => {
  it("is one past the largest position, whatever the state", () => {
    expect(nextPosition([q("a", 4, "played"), q("b", 2)])).toBe(5);
    expect(nextPosition([])).toBe(1);
  });
});
