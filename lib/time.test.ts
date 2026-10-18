import { describe, expect, it } from "vitest";

import { formatDuration, parseDuration, utcToZonedLocal, zonedLocalToUtc } from "./time";

describe("zonedLocalToUtc", () => {
  it("reads a Salta evening as UTC-3", () => {
    expect(zonedLocalToUtc("2026-10-24T21:30")?.toISOString()).toBe("2026-10-25T00:30:00.000Z");
  });

  it("handles a zone with daylight saving on both sides of the change", () => {
    // Madrid: CEST (UTC+2) until 2026-10-25 03:00, then CET (UTC+1).
    expect(zonedLocalToUtc("2026-10-24T21:30", "Europe/Madrid")?.toISOString()).toBe("2026-10-24T19:30:00.000Z");
    expect(zonedLocalToUtc("2026-10-26T21:30", "Europe/Madrid")?.toISOString()).toBe("2026-10-26T20:30:00.000Z");
  });

  it("rejects what is not a real local time", () => {
    for (const bad of ["", "2026-02-30T20:00", "2026-10-24 21:30", "2026-10-24T24:00", "2026-13-01T10:00", "tomorrow"]) {
      expect(zonedLocalToUtc(bad)).toBeNull();
    }
  });

  it("round-trips with utcToZonedLocal", () => {
    for (const local of ["2026-01-01T00:00", "2026-10-24T21:30", "2027-06-15T23:59"]) {
      expect(utcToZonedLocal(zonedLocalToUtc(local)!)).toBe(local);
    }
  });
});

describe("durations", () => {
  it("accepts mm:ss and plain seconds", () => {
    expect(parseDuration("3:45")).toBe(225);
    expect(parseDuration("225")).toBe(225);
    expect(parseDuration(" 0:59 ")).toBe(59);
    expect(formatDuration(225)).toBe("3:45");
    expect(formatDuration(59)).toBe("0:59");
  });

  it("rejects malformed durations", () => {
    for (const bad of ["", "3:60", "a:bc", "-5", "3.5"]) expect(parseDuration(bad)).toBeNull();
  });
});
