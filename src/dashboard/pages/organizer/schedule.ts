import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import type { T } from "../../i18n";
import { instantAt, parts, resetClock, WEDNESDAY } from "./resets.ts";

export { instantAt };

// Event timer: the `events` table of the game data archive (rules in the event's own
// time zone, Europe/Berlin: the EU servers keep their clock through daylight saving, 25/10/2026). Instants are UTC
// ms; pages show them in the PC's local time
// (Intl does the zone and DST conversion, see shugo/events.ts `clock`).

export type Cadence =
  | { kind: "minuteOfHour"; minutes: number[] }
  | { kind: "hourOfDay"; hours: number[] }
  | { kind: "daysAtTime"; weekdays: number[]; hour: number; minute: number }; // weekdays 0 = Sunday

/** One `events` row (gamedata_events). */
export interface GameEvent {
  event_id: string;
  category: string;
  name: string;
  timezone: string;
  duration_minutes: number;
  cadence_json: Cadence;
  location: string | null;
  server_verified: 0 | 1;
  source?: string | null; // where the rule comes from, and the day it was last checked (YYYY-MM-DD): archives from 0.99.0
  checked_on?: string | null;
}

/** "Source: wikily.gg, checked 13/12/2026" for a rule that has one, else "". */
export const sourceText = (e: GameEvent, t: T, lang: string) =>
  e.source
    ? [
        t("events.source", { src: e.source }),
        e.checked_on && t("events.checked", { date: new Date(e.checked_on).toLocaleDateString(lang, { timeZone: "UTC" }) }),
      ]
        .filter(Boolean)
        .join(", ")
    : "";

export interface EventWindow {
  event_id: string;
  start: number;
  end: number;
  active: boolean;
}

const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * The archive's reset rows on the region's reset clock (resets.ts, as the Home timers): the archive has the EU
 * reset only (17:00 Seoul = 08:00 UTC), NA resets at 09:00 New York time. Daily = hourOfDay, weekly = daysAtTime.
 */
export function regionResets(events: GameEvent[], region?: string): GameEvent[] {
  const [timezone, hour] = resetClock(region);
  return events.map((e) =>
    e.category !== "reset"
      ? e
      : {
          ...e,
          timezone,
          cadence_json:
            e.cadence_json.kind === "daysAtTime"
              ? { kind: "daysAtTime", weekdays: [WEDNESDAY], hour, minute: 0 }
              : { kind: "hourOfDay", hours: [hour] },
        },
  );
}

/** The next windows still running or ahead of now, in start order, up to count and the latest start. */
export function upcomingWindows(e: GameEvent, now: number, count = 8, until = Infinity): EventWindow[] {
  const c = e.cadence_json;
  const len = e.duration_minutes * MIN;
  const out: EventWindow[] = [];
  const add = (start: number) => {
    const end = start + len;
    if (start <= until && (end > now || (len === 0 && start > now))) out.push({ event_id: e.event_id, start, end, active: len > 0 && start <= now && now < end });
  };
  if (c.kind === "minuteOfHour") {
    // ponytail: whole-hour UTC base, right for every whole-hour zone (Europe/Berlin).
    const base = Math.floor((now - len) / HOUR) * HOUR;
    const minutes = [...c.minutes].sort((a, b) => a - b);
    for (let h = 0; out.length < count && h < 400 && base + h * HOUR <= until; h++) {
      for (const m of minutes) add(base + h * HOUR + m * MIN);
    }
  } else {
    const p = parts(now - len, e.timezone);
    const day0 = Date.UTC(p.year, p.month - 1, p.day);
    const hours = c.kind === "hourOfDay" ? [...c.hours].sort((a, b) => a - b) : [];
    const end = Number.isFinite(until) ? parts(until, e.timezone) : null;
    const lastDay = end ? Date.UTC(end.year, end.month - 1, end.day) : until;
    for (let n = 0; out.length < count && n < 400 && day0 + n * DAY <= lastDay; n++) {
      const d = new Date(day0 + n * DAY);
      const at = (h: number, min: number) => add(instantAt(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, min, e.timezone));
      if (c.kind === "daysAtTime") {
        if (c.weekdays.includes(d.getUTCDay())) at(c.hour, c.minute);
      } else for (const h of hours) at(h, 0);
    }
  }
  return out.sort((a, b) => a.start - b.start).slice(0, count);
}

/** Running window (active) or the next one, and the ms to its end / start. */
export function eventStatus(e: GameEvent, now: number) {
  const window = upcomingWindows(e, now, 1)[0];
  return { window, remaining: (window.active ? window.end : window.start) - now };
}

/**
 * The rule in words for the Timer list ("Every 3 hours, 8 times a day"). Weekdays are the PC's own (a server
 * evening can be another day elsewhere), read off the next windows.
 */
export function cadenceText(e: GameEvent, now: number, t: T, lang: string) {
  const c = e.cadence_json;
  if (c.kind === "minuteOfHour")
    return c.minutes.length === 1 && c.minutes[0] === 0
      ? t("events.cad.hourly")
      : t("events.cad.hourlyAt", { list: c.minutes.map((m) => `:${String(m).padStart(2, "0")}`).join(", ") });
  if (c.kind === "hourOfDay") {
    if (c.hours.length === 1) return t("events.cad.daily");
    const h = [...c.hours].sort((a, b) => a - b);
    const step = h[1] - h[0];
    return step * h.length === 24 && h.every((x, i) => x === h[0] + i * step)
      ? t("events.cad.everyHours", { h: step, n: h.length })
      : t("events.cad.timesDay", { n: h.length });
  }
  const n = c.weekdays.length;
  const days = upcomingWindows(e, now, n)
    .map((w) => new Date(w.start))
    .sort((a, b) => ((a.getDay() + 6) % 7) - ((b.getDay() + 6) % 7)) // Monday first
    .map((d) => d.toLocaleDateString(lang, { weekday: "short" }))
    .join(", ");
  return t(n === 1 ? "events.cad.weekly" : "events.cad.timesWeek", { n, days });
}

/** True if any event starts in (from, to]: the ring for the sound alert. */
export const startsBetween = (events: GameEvent[], from: number, to: number) =>
  events.some((e) => upcomingWindows(e, from, 2).some((w) => w.start > from && w.start <= to));

/**
 * Widget notice at `now`: every start in (now, now + lead], earliest first, with the names of the events
 * starting then (one line each, so bosses a minute apart each get their own). `fresh` is true when a start
 * is not in `announced` yet (one ring per start); `announced` is updated. Worked out from the clock alone,
 * so a late (throttled) tick still announces whatever is in the window.
 */
export function eventNotice(events: GameEvent[], now: number, lead: number, announced: Set<number>) {
  const by = new Map<number, string[]>();
  for (const e of events)
    for (const w of upcomingWindows(e, now, Infinity, now + lead))
      if (w.start > now && !by.get(w.start)?.includes(e.name)) by.set(w.start, [...(by.get(w.start) ?? []), e.name]);
  const soon = [...by].sort((a, b) => a[0] - b[0]).map(([start, names]) => ({ start, names }));
  for (const s of announced) if (s <= now) announced.delete(s);
  const due = soon.filter((s) => !announced.has(s.start)); // the lines that ring now
  for (const s of soon) announced.add(s.start);
  return { soon, fresh: due.length > 0, due };
}

/**
 * The notice with several leads (ms before a start, e.g. 10 and 3 minutes): each lead rings each start once, with
 * its own `announced` set in `seen` (by lead). Every start that rings now, earliest first; a start due for two leads
 * in one tick (the app opened 2 minutes before it) is listed once.
 */
export function leadNotice(events: GameEvent[], now: number, leads: number[], seen: Map<number, Set<number>>) {
  const due = new Map<number, string[]>();
  for (const lead of leads) {
    if (!seen.has(lead)) seen.set(lead, new Set());
    for (const d of eventNotice(events, now, lead, seen.get(lead)!).due) due.set(d.start, d.names);
  }
  return [...due].sort((a, b) => a[0] - b[0]).map(([start, names]) => ({ start, names }));
}

/**
 * Event rules from the archive, resets on the region's clock; [] when the archive is not downloaded yet (empty state,
 * not an error), undefined while loading. Other failures go to `onError`.
 */
export function useGameEvents(onError: (e: unknown) => void, region?: string) {
  const [events, setEvents] = useState<GameEvent[]>();
  useEffect(() => {
    invoke<GameEvent[]>("gamedata_events").then(setEvents, (e) => {
      setEvents([]);
      if (!String(e).includes("not downloaded")) onError(e);
    });
  }, []); // once per visit
  return useMemo(() => events && regionResets(events, region), [events, region]);
}
