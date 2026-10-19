import { describe, expect, it } from "vitest";

import { addDays, formatDuration, isoWeekday, nextWeekday, parseDuration, utcToZonedLocal, zonedLocalToUtc, zonedSpan } from "./time";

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

describe("calendar helpers", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("knows the weekday", () => {
    expect(isoWeekday("2026-10-19")).toBe(1); // Monday
    expect(isoWeekday("2026-10-25")).toBe(7); // Sunday
  });

  it("finds the next given weekday in Salta, today included", () => {
    // 2026-10-19 02:00 UTC is still Sunday 18th, 23:00, in Salta.
    const now = new Date("2026-10-19T02:00:00Z");
    expect(nextWeekday(now, 7)).toBe("2026-10-18");
    expect(nextWeekday(now, 1)).toBe("2026-10-19");
    expect(nextWeekday(now, 6)).toBe("2026-10-24");
  });

  it("lets a night run past midnight", () => {
    const span = zonedSpan("2026-10-24", "21:00", "02:00")!;
    expect(span.startsAt.toISOString()).toBe("2026-10-25T00:00:00.000Z");
    expect(span.endsAt.toISOString()).toBe("2026-10-25T05:00:00.000Z");
    expect(zonedSpan("2026-10-24", "20:00", "23:00")!.endsAt.toISOString()).toBe("2026-10-25T02:00:00.000Z");
    expect(zonedSpan("2026-10-24", "20:00", "20:00")).toBeNull();
    expect(zonedSpan("2026-10-24", "8pm", "23:00")).toBeNull();
  });
});
