// Aion 2 resets: daily, and weekly on Wednesday at the same hour, each region on its own clock (Nazario, 2026-12-13):
// EU at 08:00 UTC all year (09:00 in Italy in December, it moved an hour when summer time ended), NA at 09:00 New York
// time all year (it follows US daylight saving). Also the timer engine's wall clock (schedule.ts). Pure: no imports.
const REGION_RESET: Record<string, [zone: string, hour: number]> = {
  "global-eu": ["UTC", 8],
  "us-na": ["America/New_York", 9],
};
export const WEDNESDAY = 3;
/** The region's reset clock: zone and hour (EU when the region is unknown). */
export const resetClock = (region?: string) => REGION_RESET[region ?? ""] ?? REGION_RESET["global-eu"];

const fmt = new Map<string, Intl.DateTimeFormat>();
/** Wall clock of `ms` in `zone`. */
export function parts(ms: number, zone: string) {
  let f = fmt.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    fmt.set(zone, f);
  }
  const p = Object.fromEntries(f.formatToParts(ms).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
  return p as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
}

/** UTC instant of the wall time y-m-d h:min in `zone` (converges in 1-2 steps, DST included; d may overflow the month). */
export function instantAt(y: number, m: number, d: number, h: number, min: number, zone: string) {
  const wall = Date.UTC(y, m - 1, d, h, min);
  let ms = wall;
  let prev = ms;
  for (let i = 0; i < 3; i++) {
    const p = parts(ms, zone);
    prev = ms;
    ms += wall - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  // A wall time in the spring-forward gap does not exist: the steps swing between the two offsets.
  // Take the later one, as Temporal's "compatible" (02:30 on the change day fires at 03:30, not 01:30).
  return Math.max(ms, prev);
}

/** The next reset strictly after `now`, or the last one at or before it; daily without a weekday, else weekly. */
function reset(now: Date, region: string | undefined, next: boolean, weekday?: number): Date {
  const [zone, hour] = resetClock(region);
  const { year, month, day } = parts(now.getTime(), zone);
  const step = weekday === undefined ? 1 : 7;
  // Days from the region's today to the reset day on or after it (0 daily), or before it when looking back.
  let k = weekday === undefined ? 0 : (weekday - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7;
  if (!next && k > 0) k -= 7;
  const at = (days: number) => instantAt(year, month, day + days, hour, 0, zone);
  const t = at(k);
  if (next) return new Date(t <= now.getTime() ? at(k + step) : t);
  return new Date(t > now.getTime() ? at(k - step) : t);
}

export const nextDailyReset = (now: Date, region?: string) => reset(now, region, true);
export const nextWeeklyReset = (now: Date, region?: string) => reset(now, region, true, WEDNESDAY);
export const lastDailyReset = (now: Date, region?: string) => reset(now, region, false);
export const lastWeeklyReset = (now: Date, region?: string) => reset(now, region, false, WEDNESDAY);

/** The reset hour in the PC's local time, e.g. "09:00". */
export const resetTime = (now: Date, region?: string) =>
  nextDailyReset(now, region).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
