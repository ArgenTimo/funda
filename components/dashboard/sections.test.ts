import { describe, expect, it } from "vitest";

import { allModulesOn } from "@/lib/modules";
import { SECTIONS, visibleSections } from "./sections";

describe("visibleSections", () => {
  it("shows everything with every module on", () => {
    expect(visibleSections({ modules: allModulesOn })).toEqual([...SECTIONS]);
  });

  it("keeps profile, schedule and settings with every module off", () => {
    expect(visibleSections({ modules: {} })).toEqual(["profile", "schedule", "settings"]);
  });

  it("shows payout methods for tips or requests, availability for booking only", () => {
    expect(visibleSections({ modules: { tips: true } })).toContain("payouts");
    expect(visibleSections({ modules: { requests: true } })).toContain("payouts");
    expect(visibleSections({ modules: { live: true } })).not.toContain("payouts");
    expect(visibleSections({ modules: { booking: true } })).toContain("availability");
    expect(visibleSections({ modules: { tips: true } })).not.toContain("availability");
    expect(visibleSections({ modules: { requests: true } })).toContain("settlements");
    expect(visibleSections({ modules: { booking: true, live: true } })).not.toContain("settlements");
  });

  it("shows the inbox when anything can land in it", () => {
    expect(visibleSections({ modules: { booking: true } })[0]).toBe("inbox");
    expect(visibleSections({ modules: { events: true } })).toContain("inbox");
    expect(visibleSections({ modules: { live: true } })).toContain("inbox");
    expect(visibleSections({ modules: { tips: true } })).not.toContain("inbox");
  });
});
