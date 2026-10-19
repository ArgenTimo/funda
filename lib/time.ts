// Times a person types are local to where the show happens; instants are stored in UTC
// (time-and-clocks skill). v0.1 has one zone, Salta's (docs/08), until venues carry their own.

export const DEFAULT_TIME_ZONE = "America/Argentina/Salta";

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** "2026-10-24T21:30" in `timeZone` → the UTC instant, or null if the text is not such a time. */
export function zonedLocalToUtc(local: string, timeZone = DEFAULT_TIME_ZONE): Date | null {
  const m = LOCAL.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(naive);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) return null;
  // Two passes settle the offset across a daylight-saving change.
  let guess = naive - zoneOffsetMs(new Date(naive), timeZone);
  guess = naive - zoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/** The UTC instant → "YYYY-MM-DDTHH:mm" in `timeZone`, for a datetime-local input. */
export function utcToZonedLocal(instant: Date, timeZone = DEFAULT_TIME_ZONE): string {
  const shifted = new Date(instant.getTime() + zoneOffsetMs(instant, timeZone));
  return shifted.toISOString().slice(0, 16);
}

/** "mm:ss" or plain seconds → seconds, null if neither. */
export function parseDuration(input: string): number | null {
  const text = input.trim();
  if (/^\d{1,5}$/.test(text)) return Number(text);
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" of `instant` in `timeZone`. */
export function zonedDate(instant: Date, timeZone = DEFAULT_TIME_ZONE): string {
  return utcToZonedLocal(instant, timeZone).slice(0, 10);
}

/** Calendar arithmetic on "YYYY-MM-DD" (no time, so no daylight-saving drift). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** ISO weekday of a "YYYY-MM-DD": 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1;
}

/** The first date on or after today (in `timeZone`) that falls on `weekday` (1 = Monday). */
export function nextWeekday(now: Date, weekday: number, timeZone = DEFAULT_TIME_ZONE): string {
  const today = zonedDate(now, timeZone);
  return addDays(today, (weekday - isoWeekday(today) + 7) % 7);
}

/**
 * A local time span on `date`: "21:00"–"02:00" ends the next day, as a night in a bar does.
 * Returns null if either time is malformed or the span is empty.
 */
export function zonedSpan(date: string, from: string, to: string, timeZone = DEFAULT_TIME_ZONE): { startsAt: Date; endsAt: Date } | null {
  if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(to) || from === to) return null;
  const startsAt = zonedLocalToUtc(`${date}T${from}`, timeZone);
  const endsAt = zonedLocalToUtc(`${to > from ? date : addDays(date, 1)}T${to}`, timeZone);
  return startsAt && endsAt ? { startsAt, endsAt } : null;
}
