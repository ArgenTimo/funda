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
