/** Wall-clock zone the author schedules in. Morocco returned to permanent GMT (UTC+0) on 2026-09-20; the offset
 *  always comes from the runtime tz database, never from hard-coded rules. Override with NEXT_PUBLIC_SITE_TIMEZONE. */
export const SITE_TZ = process.env.NEXT_PUBLIC_SITE_TIMEZONE || "Africa/Casablanca";

function offsetMinutes(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/** "2026-12-20T20:00" typed by the author (wall-clock time in `tz`) -> exact UTC instant. */
export function zonedLocalToUtc(local: string, tz = SITE_TZ): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // two-pass fix-point handles offset changes right at the boundary
  let guess = wall - offsetMinutes(wall, tz) * 60000;
  guess = wall - offsetMinutes(guess, tz) * 60000;
  return new Date(guess);
}

/** UTC instant -> value for <input type="datetime-local"> in `tz`. */
export function utcToZonedInput(iso: string | Date, tz = SITE_TZ): string {
  const ms = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
  const shifted = new Date(ms + offsetMinutes(ms, tz) * 60000);
  return shifted.toISOString().slice(0, 16);
}
