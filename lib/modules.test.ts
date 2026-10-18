import { describe, expect, it } from "vitest";

import { allModulesOn, hasModule, modules, normalizeModules } from "./modules";

describe("modules", () => {
  it("lists the nine modules of CLAUDE.md", () => {
    expect([...modules].sort()).toEqual(
      ["artist_profile", "booking", "events", "live", "map", "requests", "tips", "venue_calendar", "venue_tips"].sort(),
    );
  });
});

describe("hasModule", () => {
  it("is on only for an explicit true", () => {
    expect(hasModule({ modules: { tips: true } }, "tips")).toBe(true);
    expect(hasModule({ modules: { tips: false } }, "tips")).toBe(false);
    expect(hasModule({ modules: { tips: "true" } }, "tips")).toBe(false);
    expect(hasModule({ modules: { tips: 1 } }, "tips")).toBe(false);
    expect(hasModule({ modules: {} }, "tips")).toBe(false);
  });

  it("is off for a missing or malformed flags value", () => {
    for (const value of [null, undefined, "tips", ["tips"], 42]) expect(hasModule({ modules: value }, "tips")).toBe(false);
    expect(hasModule(null, "tips")).toBe(false);
    expect(hasModule(undefined, "live")).toBe(false);
  });

  it("does not leak between modules", () => {
    const owner = { modules: { tips: true } };
    for (const name of modules.filter((m) => m !== "tips")) expect(hasModule(owner, name)).toBe(false);
  });
});

describe("normalizeModules", () => {
  it("drops unknown names and non-boolean values", () => {
    expect(normalizeModules({ tips: true, live: false, bogus: true, map: "yes" })).toEqual({ tips: true, live: false });
    expect(normalizeModules(null)).toEqual({});
    expect(normalizeModules(["tips"])).toEqual({});
  });

  it("allModulesOn turns every name on", () => {
    for (const name of modules) expect(hasModule({ modules: allModulesOn }, name)).toBe(true);
  });
});
