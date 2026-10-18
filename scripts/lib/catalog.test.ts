import { describe, expect, it } from "vitest";

import { compareKeys, flatten, placeholders, samePlaceholders, unflatten } from "./catalog";

describe("flatten / unflatten", () => {
  it("round-trips nested catalogues in master order", () => {
    const catalog = { a: { b: "1", c: { d: "2" } }, e: "3" };
    const flat = flatten(catalog);
    expect([...flat.keys()]).toEqual(["a.b", "a.c.d", "e"]);
    expect(unflatten(flat, ["a.b", "a.c.d", "e"])).toEqual(catalog);
  });

  it("drops keys the master does not have", () => {
    expect(unflatten(new Map([["x", "1"], ["y", "2"]]), ["y"])).toEqual({ y: "2" });
  });
});

describe("compareKeys", () => {
  it("reports missing and extra keys", () => {
    const report = compareKeys({ a: "1", g: { b: "2" } }, { a: "uno", g: { c: "3" } });
    expect(report).toEqual({ missing: ["g.b"], extra: ["g.c"] });
  });

  it("is empty for matching catalogues", () => {
    expect(compareKeys({ a: { b: "x" } }, { a: { b: "y" } })).toEqual({ missing: [], extra: [] });
  });
});

describe("placeholders", () => {
  it("finds simple and plural arguments", () => {
    expect(placeholders("Hi {name}, {count, plural, one {# song} other {# songs}}")).toEqual(["count", "name"]);
  });

  it("detects a translation that lost or renamed a placeholder", () => {
    expect(samePlaceholders("For {name}", "Para {name}")).toBe(true);
    expect(samePlaceholders("For {name}", "Para {nombre}")).toBe(false);
    expect(samePlaceholders("For {name}", "Para alguien")).toBe(false);
  });
});
