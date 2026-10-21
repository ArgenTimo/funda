import { describe, expect, it } from "vitest";

import { isRateKind, moveItem, rateNeedsAmount } from "./rates";

describe("rates", () => {
  it("knows which kinds carry an amount", () => {
    expect(rateNeedsAmount("thanks")).toBe(false);
    expect(rateNeedsAmount("tips")).toBe(false);
    for (const kind of ["fixed", "from", "per_hour", "per_set"] as const) expect(rateNeedsAmount(kind)).toBe(true);
  });

  it("recognises only the listed kinds", () => {
    expect(isRateKind("per_set")).toBe(true);
    expect(isRateKind("free")).toBe(false);
  });

  it("moves an item one place and stops at the ends", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(moveItem(items, "b", "up").map((i) => i.id)).toEqual(["b", "a", "c"]);
    expect(moveItem(items, "b", "down").map((i) => i.id)).toEqual(["a", "c", "b"]);
    expect(moveItem(items, "a", "up").map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(moveItem(items, "c", "down").map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(moveItem(items, "z", "up").map((i) => i.id)).toEqual(["a", "b", "c"]);
  });
});
