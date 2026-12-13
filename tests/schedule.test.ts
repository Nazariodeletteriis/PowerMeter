// Event timer engine. Run: node --test tests/schedule.test.ts  (Node 22.18+ strips the types)
import assert from "node:assert/strict";
import { test } from "node:test";
import { cadenceText, eventNotice, eventStatus, instantAt, startsBetween, upcomingWindows, type GameEvent } from "../src/dashboard/pages/organizer/schedule.ts";
import { clock } from "../src/dashboard/pages/shugo/events.ts";

const rule = (event_id: string, cadence_json: GameEvent["cadence_json"], duration_minutes = 0): GameEvent => ({
  event_id, category: "event", name: event_id, timezone: "Asia/Seoul", duration_minutes, cadence_json, location: null, server_verified: 0,
});
const daily = rule("daily-reset", { kind: "hourOfDay", hours: [16] });
const weekly = rule("weekly-reset", { kind: "daysAtTime", weekdays: [3], hour: 16, minute: 0 });
const shugo = rule("shugo-festival", { kind: "minuteOfHour", minutes: [0] }, 10);
const rift = rule("spacetime-rift", { kind: "hourOfDay", hours: [0, 3, 6, 9, 12, 15, 18, 21] }, 60);
const at = (iso: string) => Date.parse(iso);
const local = (ms: number, zone: string) => clock(ms, "en-GB", zone);

test("16:00 KST across the European switch to winter time (2026-10-25)", () => {
  const [sat, sun] = upcomingWindows(daily, at("2026-10-24T00:00:00Z"), 2);
  assert.equal(sat.start, at("2026-10-24T07:00:00Z"));
  assert.equal(sun.start, at("2026-10-25T07:00:00Z"));
  assert.equal(local(sat.start, "Europe/Rome"), "09:00"); // CEST, UTC+2
  assert.equal(local(sun.start, "Europe/Rome"), "08:00"); // CET, UTC+1
  // No DST: same wall time both days.
  for (const w of [sat, sun]) {
    assert.equal(local(w.start, "Asia/Tokyo"), "16:00");
    assert.equal(local(w.start, "Asia/Kolkata"), "12:30");
  }
});

test("rift windows stay 3 hours apart through the DST night", () => {
  const ws = upcomingWindows(rift, at("2026-10-24T20:00:00Z"), 6);
  for (let i = 1; i < ws.length; i++) assert.equal(ws[i].start - ws[i - 1].start, 3 * 3600e3);
  assert.deepEqual(ws.map((w) => local(w.start, "Europe/Rome")), ["23:00", "02:00", "04:00", "07:00", "10:00", "13:00"]);
});

test("wall time to instant in a DST zone", () => {
  assert.equal(instantAt(2026, 10, 24, 12, 0, "Europe/Rome"), at("2026-10-24T10:00:00Z"));
  assert.equal(instantAt(2026, 10, 25, 12, 0, "Europe/Rome"), at("2026-10-25T11:00:00Z"));
  assert.equal(instantAt(2026, 3, 29, 12, 0, "Europe/Rome"), at("2026-03-29T10:00:00Z"));
});

test("window boundaries: start inclusive, end exclusive", () => {
  const start = at("2026-10-10T03:00:00Z"); // 12:00 KST
  assert.deepEqual(eventStatus(shugo, start - 1), { window: { event_id: "shugo-festival", start, end: start + 600e3, active: false }, remaining: 1 });
  assert.equal(eventStatus(shugo, start).window.active, true);
  assert.equal(eventStatus(shugo, start + 600e3 - 1).remaining, 1);
  const after = eventStatus(shugo, start + 600e3);
  assert.equal(after.window.active, false);
  assert.equal(after.window.start, start + 3600e3);
  // Zero-length events (resets) are never "active": at the instant they move to the next one.
  assert.equal(eventStatus(daily, at("2026-10-24T07:00:00Z")).window.start, at("2026-10-25T07:00:00Z"));
});

test("weekly reset: Wednesday 16:00 KST", () => {
  const saturday = at("2026-10-10T12:00:00Z");
  assert.equal(eventStatus(weekly, saturday).window.start, at("2026-10-14T07:00:00Z"));
  // At the reset instant the next one is a week later.
  assert.equal(eventStatus(weekly, at("2026-10-14T07:00:00Z")).window.start, at("2026-10-21T07:00:00Z"));
  // Wednesday 16:00 KST is still Wednesday 09:00 in Rome before the switch, 08:00 after.
  const [a, b, c] = upcomingWindows(weekly, saturday, 3);
  assert.deepEqual([a, b, c].map((w) => local(w.start, "Europe/Rome")), ["09:00", "09:00", "08:00"]);
});

test("sound alert fires once, on the start", () => {
  const start = at("2026-10-10T03:00:00Z");
  assert.equal(startsBetween([shugo], start - 1000, start), true);
  assert.equal(startsBetween([shugo], start, start + 1000), false);
  assert.equal(startsBetween([], start - 1000, start), false);
});

// Widget notice (src/widget/eventAlert.ts): every event gets its own 10-minute alert.
const LEAD = 600e3;
const everyDay = [0, 1, 2, 3, 4, 5, 6];
const boss = (id: string, minute: number) => rule(id, { kind: "daysAtTime", weekdays: everyDay, hour: 16, minute });
/** Ticks `step` ms apart over [from, to): when each ring happened and what the strip listed then. */
function run(events: GameEvent[], from: number, to: number, step: number) {
  const announced = new Set<number>();
  const rings: { at: number; soon: ReturnType<typeof eventNotice>["soon"] }[] = [];
  for (let now = from; now < to; now += step) {
    const n = eventNotice(events, now, LEAD, announced);
    if (n.fresh) rings.push({ at: now, soon: n.soon });
  }
  return rings;
}

test("3 world bosses one minute apart: 3 alerts, each 10 minutes ahead", () => {
  const t0 = at("2026-10-16T07:00:00Z"); // 16:00 KST, 09:00 in Rome
  const rings = run([boss("a", 0), boss("b", 1), boss("c", 2)], t0 - 12 * 60e3, t0 + 3 * 60e3, 1000);
  assert.deepEqual(rings.map((r) => r.at), [t0 - LEAD, t0 + 60e3 - LEAD, t0 + 120e3 - LEAD]);
  // Two minutes later the strip lists all three, each with its own start.
  const all = run([boss("a", 0), boss("b", 1), boss("c", 2)], t0 - 8 * 60e3, t0 - 8 * 60e3 + 1, 1)[0].soon;
  assert.deepEqual(all, [{ start: t0, names: ["a"] }, { start: t0 + 60e3, names: ["b"] }, { start: t0 + 120e3, names: ["c"] }]);
});

test("bosses on the same minute share one line and one ring", () => {
  const t0 = at("2026-10-16T07:00:00Z");
  const rings = run([boss("argo", 0), boss("kaira", 0), boss("tamasa", 0)], t0 - 11 * 60e3, t0, 1000);
  assert.equal(rings.length, 1);
  assert.deepEqual(rings[0].soon, [{ start: t0, names: ["argo", "kaira", "tamasa"] }]);
});

test("Shugo Festival rings every hour, also while a round is running", () => {
  const t0 = at("2026-10-16T07:00:00Z");
  const rings = run([shugo], t0 - 15 * 60e3, t0 + 3 * 3600e3, 30e3);
  assert.deepEqual(rings.map((r) => r.soon[0].start), [0, 1, 2, 3].map((h) => t0 + h * 3600e3)); // the last one rings at 2:50
  for (const r of rings) assert.ok(r.soon[0].start - r.at <= LEAD);
});

test("a late tick (throttled timer) still alerts; after the start it no longer does", () => {
  const t0 = at("2026-10-16T07:00:00Z");
  const announced = new Set<number>();
  assert.equal(eventNotice([shugo], t0 - 11 * 60e3, LEAD, announced).fresh, false);
  const late = eventNotice([shugo], t0 - 30e3, LEAD, announced); // next tick 10.5 minutes later
  assert.equal(late.fresh, true);
  assert.deepEqual(late.soon, [{ start: t0, names: ["shugo-festival"] }]);
  assert.equal(eventNotice([shugo], t0 - 29e3, LEAD, announced).fresh, false, "rings once per start");
  assert.equal(eventNotice([shugo], t0 + 60e3, LEAD, new Set()).soon.length, 0, "already started: nothing to announce");
});

test("an active window does not consume any of the upcoming widget alerts", () => {
  const hour = at("2026-10-16T07:00:00Z");
  const frequent = rule("frequent", { kind: "minuteOfHour", minutes: [0, 1, 3, 6, 9, 11] }, 2);
  const seen = new Set<number>();
  const now = hour + 30e3;
  const lead = 8.5 * 60e3;
  const first = eventNotice([frequent], now, lead, seen);
  assert.deepEqual(first.soon.map(({ start }) => start), [1, 3, 6, 9].map((minute) => hour + minute * 60e3));
  assert.equal(first.fresh, true);
  assert.equal(eventNotice([frequent], now, lead, seen).fresh, false);
});

// Timer list: the rule in words. Fake t: key plus its vars.
test("cadence in words", () => {
  const t = (key: string, vars?: Record<string, string | number>) => `${key} ${JSON.stringify(vars ?? {})}`;
  const now = at("2026-10-15T10:00:00Z");
  assert.equal(cadenceText(shugo, now, t, "en-GB"), "events.cad.hourly {}");
  assert.equal(cadenceText(rift, now, t, "en-GB"), 'events.cad.everyHours {"h":3,"n":8}');
  assert.equal(cadenceText(daily, now, t, "en-GB"), "events.cad.daily {}");
  assert.equal(cadenceText(rule("x", { kind: "hourOfDay", hours: [12, 20] }), now, t, "en-GB"), 'events.cad.timesDay {"n":2}');
  assert.equal(cadenceText(rule("x", { kind: "minuteOfHour", minutes: [0, 30] }), now, t, "en-GB"), 'events.cad.hourlyAt {"list":":00, :30"}');
  // 21:00 KST is 12:00 UTC: the same weekday on any PC from UTC-12 to UTC+11. Monday first.
  const nahma = rule("nahma", { kind: "daysAtTime", weekdays: [0, 5], hour: 21, minute: 0 });
  assert.equal(cadenceText(nahma, now, t, "en-GB"), 'events.cad.timesWeek {"n":2,"days":"Fri, Sun"}');
  assert.match(cadenceText(weekly, now, t, "en-GB"), /^events\.cad\.weekly \{"n":1,/); // 07:00 UTC: Tuesday west of UTC-7
});

test("empty cadences return [] and do not hang", () => {
  const now = Date.UTC(2026, 10, 17);
  assert.deepEqual(upcomingWindows(rule("e1", { kind: "minuteOfHour", minutes: [] }, 10), now, 8), []);
  assert.deepEqual(upcomingWindows(rule("e2", { kind: "hourOfDay", hours: [] }), now, 8), []);
  assert.deepEqual(upcomingWindows(rule("e3", { kind: "daysAtTime", weekdays: [], hour: 16, minute: 0 }), now, 8), []);
});
