import { describe, expect, it } from "vitest";

import { utcToZonedLocal } from "@/lib/time";
import { freeSlots } from "./slots";

// Salta is UTC-3 all year.
const at = (local: string) => new Date(`${local}:00-03:00`);
const local = (d: Date) => utcToZonedLocal(d);

describe("freeSlots", () => {
  const now = at("2026-10-19T12:00"); // a Monday

  it("unrolls a weekly slot into the next dates, a night past midnight ending the next day", () => {
    const friday = { startsAt: at("2026-09-04T21:00"), endsAt: at("2026-09-05T02:00"), recurringRule: "FREQ=WEEKLY" };
    const slots = freeSlots([friday], [], now);
    expect(slots.map((s) => [local(s.startsAt), local(s.endsAt), s.weekly])).toEqual([
      ["2026-10-23T21:00", "2026-10-24T02:00", true],
      ["2026-10-30T21:00", "2026-10-31T02:00", true],
      ["2026-11-06T21:00", "2026-11-07T02:00", true],
    ]);
  });

  it("drops past slots and times already booked, keeps a slot that is on right now", () => {
    const slots = freeSlots(
      [
        { startsAt: at("2026-10-10T21:00"), endsAt: at("2026-10-10T23:00"), recurringRule: null },
        { startsAt: at("2026-10-19T11:00"), endsAt: at("2026-10-19T13:00"), recurringRule: null },
        { startsAt: at("2026-10-24T21:00"), endsAt: at("2026-10-24T23:59"), recurringRule: null },
        { startsAt: at("2026-10-25T21:00"), endsAt: at("2026-10-25T23:00"), recurringRule: null },
      ],
      [{ startsAt: at("2026-10-24T22:00"), endsAt: at("2026-10-25T00:30") }],
      now,
    );
    expect(slots.map((s) => local(s.startsAt))).toEqual(["2026-10-19T11:00", "2026-10-25T21:00"]);
  });

  it("sorts, merges duplicates, stops at the horizon and the limit, ignores rules it does not know", () => {
    const weekly = { startsAt: at("2026-10-21T20:00"), endsAt: at("2026-10-21T22:00"), recurringRule: "FREQ=WEEKLY" };
    const once = { startsAt: at("2026-10-21T20:00"), endsAt: at("2026-10-21T22:00"), recurringRule: null };
    const daily = { startsAt: at("2026-10-20T20:00"), endsAt: at("2026-10-20T22:00"), recurringRule: "FREQ=DAILY" };
    expect(freeSlots([weekly, once, daily], [], now, { weeks: 2 }).map((s) => local(s.startsAt))).toEqual(["2026-10-21T20:00", "2026-10-28T20:00"]);
    // One weekly slot shows its next three free dates, not a page of the same weekday.
    expect(freeSlots([weekly], [], now)).toHaveLength(3);
    const day = (n: number) => ({ startsAt: at(`2026-10-2${n}T20:00`), endsAt: at(`2026-10-2${n}T22:00`), recurringRule: "FREQ=WEEKLY" });
    expect(freeSlots([day(1), day(2), day(3)], [], now)).toHaveLength(8);
  });
});
