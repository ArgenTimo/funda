import { addDays, DEFAULT_TIME_ZONE, utcToZonedLocal, zonedSpan } from "@/lib/time";

// Free slots on the booking page (docs/01 "Venue — booking page"): the artist's one-off and weekly
// slots, unrolled into the next dates, minus the past and the times a show is already planned.

export type StoredSlot = { startsAt: Date; endsAt: Date; recurringRule: string | null };
export type Span = { startsAt: Date; endsAt: Date };
export type FreeSlot = Span & { weekly: boolean };

export const FREE_SLOT_LIMIT = 8;
/** How far ahead weekly slots are unrolled. */
export const FREE_SLOT_WEEKS = 8;
/** One weekly slot fills at most this many cards: a list of seven Thursdays hides the form. */
export const WEEKLY_SHOWN = 3;

const overlaps = (a: Span, b: Span) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

/** Every occurrence of one slot from its first date on, up to `weeks` weeks after `now`. */
function occurrences(slot: StoredSlot, now: Date, weeks: number, timeZone: string): FreeSlot[] {
  if (slot.recurringRule === null) return [{ startsAt: slot.startsAt, endsAt: slot.endsAt, weekly: false }];
  // v0.1 stores only FREQ=WEEKLY (server/services/schedule.ts); anything else is not offered.
  if (slot.recurringRule !== "FREQ=WEEKLY") return [];
  const start = utcToZonedLocal(slot.startsAt, timeZone);
  const from = start.slice(11);
  const to = utcToZonedLocal(slot.endsAt, timeZone).slice(11);
  const horizon = now.getTime() + weeks * 7 * 24 * 60 * 60 * 1000;
  // Skip ahead to the week before now, so an old weekly slot does not walk through years of dates.
  const weeksPast = Math.max(0, Math.floor((now.getTime() - slot.startsAt.getTime()) / (7 * 24 * 60 * 60 * 1000)) - 1);
  const out: FreeSlot[] = [];
  for (let week = weeksPast; ; week++) {
    const span = zonedSpan(addDays(start.slice(0, 10), week * 7), from, to, timeZone);
    if (!span || span.startsAt.getTime() > horizon) break;
    out.push({ ...span, weekly: true });
  }
  return out;
}

export function freeSlots(slots: StoredSlot[], busy: Span[], now: Date, options: { limit?: number; weeks?: number; timeZone?: string } = {}): FreeSlot[] {
  const { limit = FREE_SLOT_LIMIT, weeks = FREE_SLOT_WEEKS, timeZone = DEFAULT_TIME_ZONE } = options;
  const all = slots
    .flatMap((slot) =>
      occurrences(slot, now, weeks, timeZone)
        .filter((s) => s.endsAt > now && !busy.some((b) => overlaps(s, b)))
        .slice(0, slot.recurringRule === null ? undefined : WEEKLY_SHOWN),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  // Two slots the artist entered for the same time are one free time.
  const unique = all.filter((s, i) => i === 0 || s.startsAt.getTime() !== all[i - 1]!.startsAt.getTime());
  return unique.slice(0, limit);
}
