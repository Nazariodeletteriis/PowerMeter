// Event timer engine. Run: node --test tests/schedule.test.ts  (Node 22.18+ strips the types)
import assert from "node:assert/strict";
import { test } from "node:test";
import { cadenceText, eventNotice, eventStatus, instantAt, leadNotice, regionResets, startsBetween, timerRules, upcomingWindows, type GameEvent } from "../src/dashboard/pages/organizer/schedule.ts";
import { fieldBossRespawns } from "../src/dashboard/pages/organizer/fieldbosses.ts";
import { clock } from "../src/dashboard/pages/shugo/events.ts";
import { nextDailyReset, nextWeeklyReset } from "../src/dashboard/pages/organizer/resets.ts";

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

// DST with the real rules: the events CSV is in Europe/Berlin (spring forward 2026-03-29, fall back 2026-10-25).
const berlin = (id: string, cadence: GameEvent["cadence_json"], duration = 0): GameEvent => ({ ...rule(id, cadence, duration), timezone: "Europe/Berlin" });
const nightly = berlin("nightly", { kind: "daysAtTime", weekdays: everyDay, hour: 2, minute: 30 }); // 02:30 Berlin: gone in spring, twice in autumn

for (const [season, from] of [["spring", "2026-03-28T00:00:00Z"], ["autumn", "2026-10-24T00:00:00Z"]] as const) {
  test(`02:30 Berlin across the ${season} switch: one start per day, one ring per start, no crash`, () => {
    const ws = upcomingWindows(nightly, at(from), 3);
    assert.equal(ws.length, 3);
    for (let i = 1; i < ws.length; i++) assert.ok([23, 24, 25, 26].includes((ws[i].start - ws[i - 1].start) / 3600e3), "a day apart, give or take the hour");
    const rings = run([nightly], at(from), at(from) + 3 * 24 * 3600e3, 60e3);
    assert.deepEqual(rings.map((r) => r.soon.length), [1, 1, 1]);
    assert.deepEqual(rings.map((r) => r.soon[0].start), ws.map((w) => w.start));
  });
}

test("02:30 Berlin in the repeated autumn hour fires once, on the second pass (CET)", () => {
  const [, day] = upcomingWindows(nightly, at("2026-10-24T00:00:00Z"), 2);
  assert.equal(day.start, at("2026-10-25T01:30:00Z")); // 02:30 happens at 00:30Z (CEST) and 01:30Z (CET)
});

test("a time that does not exist fires after the gap (03:30 CEST), as Temporal's compatible", () => {
  const [, day] = upcomingWindows(nightly, at("2026-03-28T00:00:00Z"), 2);
  assert.equal(day.start, at("2026-03-29T01:30:00Z"));
});

test("weekly reset Wednesday 17:00 KST is 08:00 UTC: 09:00 in Rome in winter, 10:00 in summer", () => {
  const wed = rule("wed", { kind: "daysAtTime", weekdays: [3], hour: 17, minute: 0 });
  for (const [from, utc, rome] of [["2026-01-05T00:00:00Z", "2026-01-07T08:00:00Z", "09:00"], ["2026-07-06T00:00:00Z", "2026-07-08T08:00:00Z", "10:00"]]) {
    const { start } = upcomingWindows(wed, at(from), 1)[0];
    assert.equal(start, at(utc));
    assert.equal(local(start, "Europe/Rome"), rome);
  }
  // A Berlin rule keeps its wall time in Rome all year (same DST rules), unlike the Seoul one.
  const evening = berlin("eight", { kind: "hourOfDay", hours: [20] });
  for (const from of ["2026-01-05T00:00:00Z", "2026-07-06T00:00:00Z"]) assert.equal(local(upcomingWindows(evening, at(from), 1)[0].start, "Europe/Rome"), "20:00");
});

// Clock jumps. eventAlert.ts is DOM + Tauri at import, so only the pure part is tested: eventNotice + its `announced` set.
// Out of reach here: the setInterval/ring side effects and the popup queue (EventPopup.tsx).
const t0 = at("2026-10-16T07:00:00Z");
const m = 60e3;
const a = boss("a", 0);
/** eventNotice at each `now` in turn (the clock may jump); the times it rang. */
const rings = (events: GameEvent[], times: number[], announced = new Set<number>()) => times.filter((now) => eventNotice(events, now, LEAD, announced).fresh);

test("clock stepped back before the start (NTP, -1 h): no second ring for the same start", () => {
  assert.deepEqual(rings([a], [t0 - 9 * m, t0 - 5 * m, t0 - 65 * m, t0 - 30 * m, t0 - 9 * m, t0 - 1 * m]), [t0 - 9 * m]);
});

test("clock stepped back past the start: the start was forgotten, so it rings again on the way back (documents current behaviour)", () => {
  // `announced` drops every start <= now; after -1 h the same instant is a new, upcoming start again.
  assert.deepEqual(rings([a], [t0 - 9 * m, t0 + m, t0 - 59 * m, t0 - 9 * m, t0 - m]), [t0 - 9 * m, t0 - 9 * m]);
});

test("clock jumped forward 3 h (sleep): past starts are not announced, only what is inside the lead", () => {
  const announced = new Set<number>();
  assert.equal(eventNotice([shugo], t0 - 9 * m, LEAD, announced).fresh, true);
  const wake = t0 + 3 * 3600e3 - 5 * m; // t0+1h and t0+2h went by while asleep
  const n = eventNotice([shugo], wake, LEAD, announced);
  assert.deepEqual(n.soon, [{ start: t0 + 3 * 3600e3, names: ["shugo-festival"] }]);
  assert.equal(n.fresh, true);
  assert.deepEqual([...announced], [t0 + 3 * 3600e3], "the forgotten start is pruned, no past start is kept");
  // Waking just after a start: nothing to say.
  const late = eventNotice([a], t0 + 1000, LEAD, new Set([t0]));
  assert.deepEqual(late, { soon: [], fresh: false, due: [] });
});

test("every tick leaves only future starts in `announced`, whatever the clock does", () => {
  const announced = new Set<number>();
  for (const now of [t0 - 9 * m, t0 + 3 * m, t0 - 50 * m, t0 + 6 * 3600e3, t0 - 2 * 24 * 3600e3, t0 - 5 * m]) {
    eventNotice([a, shugo], now, LEAD, announced);
    assert.ok([...announced].every((s) => s > now), `at ${new Date(now).toISOString()}`);
  }
});

// Lead changed while the widget runs (Timer page sets 1, 3, 5 or 10; eventAlert.ts passes the current value on every tick).
test("lead 10 already announced, then 5: the same start is not announced again", () => {
  const announced = new Set<number>();
  assert.equal(eventNotice([a], t0 - 9 * m, 10 * m, announced).fresh, true);
  assert.equal(eventNotice([a], t0 - 8 * m, 5 * m, announced).soon.length, 0, "outside the new lead");
  const inside = eventNotice([a], t0 - 4 * m, 5 * m, announced);
  assert.equal(inside.soon.length, 1);
  assert.equal(inside.fresh, false);
});

test("lead raised 3 -> 10 with 7 min left: announces at once, then stays quiet", () => {
  const announced = new Set<number>();
  assert.equal(eventNotice([a], t0 - 7 * m, 3 * m, announced).soon.length, 0);
  assert.equal(eventNotice([a], t0 - 7 * m + 1000, 10 * m, announced).fresh, true);
  assert.equal(eventNotice([a], t0 - 2 * m, 3 * m, announced).fresh, false, "back to 3: already rung");
});

test("lead raised after a ring: the event already rung stays quiet, a later one now inside the lead rings", () => {
  const b = boss("b", 8); // 8 min after a
  const announced = new Set<number>();
  assert.equal(eventNotice([a, b], t0 - 2 * m, 3 * m, announced).fresh, true); // a
  assert.equal(eventNotice([a, b], t0 - m, 3 * m, announced).fresh, false);
  const wide = eventNotice([a, b], t0 - m, 10 * m, announced); // b is 9 min away
  assert.deepEqual(wide.soon.map((s) => s.start), [t0, t0 + 8 * m]);
  assert.equal(wide.fresh, true);
});

test("two starts becoming fresh in the same tick are both due (one ring, a popup line each)", () => {
  const n = eventNotice([a, boss("b", 1)], t0 - 7 * m, LEAD, new Set());
  assert.equal(n.fresh, true);
  assert.deepEqual(n.due, [{ start: t0, names: ["a"] }, { start: t0 + m, names: ["b"] }]);
});

// Several leads (Timer page: any of 1, 3, 5, 10; eventAlert.ts calls leadNotice on every tick).
test("leads 10 and 3: each start rings at both, and a later start can be due before an earlier one", () => {
  const b = boss("b", 7); // 16:07
  const seen = new Map<number, Set<number>>();
  const ticks = [];
  for (let now = t0 - 12 * m; now < t0 + 8 * m; now += 1000) {
    const due = leadNotice([a, b], now, [10 * m, 3 * m], seen);
    if (due.length) ticks.push({ at: now, starts: due.map((d) => d.start) });
  }
  assert.deepEqual(ticks, [
    { at: t0 - 10 * m, starts: [t0] }, // a, 10 min
    { at: t0 - 3 * m, starts: [t0, t0 + 7 * m] }, // a at 3 min and b at 10 min in the same tick: a is not the last
    { at: t0 + 4 * m, starts: [t0 + 7 * m] }, // b, 3 min
  ]);
});

test("leads 10 and 3, app opened 2 min before a start: it rings once, not twice", () => {
  assert.deepEqual(leadNotice([a], t0 - 2 * m, [10 * m, 3 * m], new Map()), [{ start: t0, names: ["a"] }]);
});

test("a lead added at runtime and primed first (eventAlert.ts) does not ring for what is already inside it", () => {
  const seen = new Map<number, Set<number>>();
  assert.equal(leadNotice([a], t0 - 9 * m, [10 * m], seen).length, 1);
  leadNotice([a], t0 - 5 * m, [5 * m], seen); // the priming call: result dropped
  assert.equal(leadNotice([a], t0 - 4 * m, [10 * m, 5 * m], seen).length, 0);
  assert.equal(leadNotice([a], t0 - 2 * m, [10 * m, 5 * m, 1 * m], seen).length, 0, "1 min not reached yet");
  assert.equal(leadNotice([a], t0 - 50e3, [10 * m, 5 * m, 1 * m], seen).length, 1, "1 min was added unprimed: rings at 1 min");
});

// Simultaneous events.
test("different rules, zones and cadence kinds starting at the same instant share one line and one ring", () => {
  const seoul = boss("seoul", 0); // 16:00 KST = 07:00Z
  const cest = berlin("cest", { kind: "hourOfDay", hours: [9] }); // 09:00 Berlin = 07:00Z on 2026-10-16
  const twin = berlin("seoul", { kind: "minuteOfHour", minutes: [0] }, 10); // same name again: listed once
  const found = run([seoul, cest, twin], t0 - 11 * m, t0, 1000);
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].soon, [{ start: t0, names: ["seoul", "cest"] }]);
});

test("bosses one minute apart, ticks every 30 s: one ring each, none skipped or repeated", () => {
  // Cadences have minute resolution, so starts 30 s apart cannot exist; this is the closest the engine gets.
  const rs = run([a, boss("b", 1)], t0 - 12 * m, t0 + 2 * m, 30e3);
  assert.deepEqual(rs.map((r) => r.at), [t0 - LEAD, t0 + m - LEAD]);
});

// Field boss respawns (Timer page): kill time + respawn interval from the fight history, newest first.
const KORIN = 2100141; // every 60 min
const NEIKEL = 2100003; // every 30 min
const kill = (mobCode: number, killedAt: number, killed = true) => ({ id: `${mobCode}-${killedAt}`, bossName: `boss${mobCode}`, startTimeMs: killedAt - 20e3, durationMs: 20e3, jobs: [], isTrain: false, mode: "boss", mobCode, killed });

test("field boss killed twice: only the newest kill counts", () => {
  const now = t0;
  const [r, ...rest] = fieldBossRespawns([kill(KORIN, now - 10 * m), kill(KORIN, now - 90 * m)], now);
  assert.equal(rest.length, 0);
  assert.equal(r.killedAt, now - 10 * m);
  assert.equal(r.respawnAt, now + 50 * m);
  // Whatever the order of the history, the newest kill wins.
  assert.equal(fieldBossRespawns([kill(KORIN, now - 90 * m), kill(KORIN, now - 10 * m)], now)[0].killedAt, now - 10 * m);
});

test("a prediction expires one interval after the respawn; wipes and unknown mobs ignored", () => {
  const now = t0;
  assert.equal(fieldBossRespawns([kill(KORIN, now - 120 * m)], now).length, 1, "Korin (1 h): kept until 1 h after its respawn");
  assert.equal(fieldBossRespawns([kill(KORIN, now - 120 * m - 1)], now).length, 0);
  assert.deepEqual(fieldBossRespawns([kill(KORIN, now - 5 * m, false), kill(1, now - 5 * m)], now), []);
  // A wipe after the kill does not replace it.
  assert.equal(fieldBossRespawns([kill(KORIN, now - m, false), kill(KORIN, now - 20 * m)], now)[0].killedAt, now - 20 * m);
});

test("field bosses: soonest respawn first; an overdue one stays listed; a clock stepped back keeps a 'future' kill", () => {
  const now = t0;
  const list = fieldBossRespawns([kill(KORIN, now - 5 * m), kill(NEIKEL, now - 40 * m), kill(KORIN + 1, now)], now);
  assert.deepEqual(list.map((r) => r.code), [NEIKEL, KORIN]); // Neikel was due 10 min ago; 2100142 is no field boss
  assert.ok(list[0].respawnAt < now);
  // Clock 1 h back: the kill is now in the future, still kept, respawn unchanged.
  const back = fieldBossRespawns([kill(KORIN, now - 5 * m)], now - 60 * m);
  assert.deepEqual(back.map((r) => r.respawnAt), [now + 55 * m]);
});

test("reset rows follow the region's reset clock, as the Home timers (4.4)", () => {
  // The archive's rows as on the server: EU only, 17:00 Seoul = 08:00 UTC.
  const csv = [
    { ...daily, category: "reset", cadence_json: { kind: "hourOfDay", hours: [17] } } as GameEvent,
    { ...weekly, category: "reset", cadence_json: { kind: "daysAtTime", weekdays: [3], hour: 17, minute: 0 } } as GameEvent,
    shugo,
  ];
  // Around the US (8/3, 1/11/2026) and EU (29/3, 25/10/2026) clock changes, and a plain winter week.
  const days = ["2026-03-07T20:00:00Z", "2026-03-09T12:00:00Z", "2026-03-28T12:00:00Z", "2026-10-24T12:00:00Z", "2026-10-31T20:00:00Z", "2026-12-13T07:59:59Z"];
  for (const region of ["global-eu", "us-na", undefined]) {
    const [d, w, s] = regionResets(csv, region);
    assert.equal(s, shugo); // other rows untouched
    for (const iso of days) {
      const now = new Date(iso);
      assert.equal(upcomingWindows(d, now.getTime(), 1)[0].start, nextDailyReset(now, region).getTime(), `${region} daily ${iso}`);
      assert.equal(upcomingWindows(w, now.getTime(), 1)[0].start, nextWeeklyReset(now, region).getTime(), `${region} weekly ${iso}`);
    }
  }
  // EU stays 08:00 UTC in summer; NA is 09:00 New York: 13:00 UTC in summer, 14:00 in winter.
  const [euD] = regionResets(csv, "global-eu");
  const [naD] = regionResets(csv, "us-na");
  assert.equal(upcomingWindows(euD, at("2026-07-01T00:00:00Z"), 1)[0].start, at("2026-07-01T08:00:00Z"));
  assert.equal(upcomingWindows(naD, at("2026-07-01T00:00:00Z"), 1)[0].start, at("2026-07-01T13:00:00Z"));
  assert.equal(upcomingWindows(naD, at("2026-12-14T00:00:00Z"), 1)[0].start, at("2026-12-14T14:00:00Z"));
});

// 4.6: the servers' return after the Wednesday maintenance moves that week's boss windows (usual: 10:30 server time).
const argo: GameEvent = {
  ...rule("argo-spirit-king-morning", { kind: "daysAtTime", weekdays: [0, 1, 2, 3, 4, 5, 6], hour: 10, minute: 30 }, 30),
  name: "Argo", timezone: "Europe/Berlin",
};
const kaira: GameEvent = { ...rule("watcher-kaira", { kind: "hourOfDay", hours: [1, 4, 7, 10, 13, 16, 19, 22] }, 30), timezone: "Europe/Berlin" };
const back = (iso: string, region = "EU") => [{ region, weekOf: iso.slice(0, 10), onlineAt: at(iso) }];

test("a later return moves the week's boss windows, up to the next weekly reset; other rules and weeks keep their times", () => {
  const [a, sh] = timerRules([argo, shugo], "global-eu", back("2026-12-16T09:50:00Z"));
  const starts = upcomingWindows(a, at("2026-12-16T08:00:00Z"), 8).map((w) => new Date(w.start).toISOString());
  assert.deepEqual(starts, [
    "2026-12-16T09:50:00.000Z", "2026-12-17T09:50:00.000Z", "2026-12-18T09:50:00.000Z", "2026-12-19T09:50:00.000Z",
    "2026-12-20T09:50:00.000Z", "2026-12-21T09:50:00.000Z", "2026-12-22T09:50:00.000Z",
    "2026-12-23T09:30:00.000Z", // next week: no return entered yet, the usual time
  ]);
  assert.equal(upcomingWindows(sh, at("2026-12-16T09:55:00Z"), 1)[0].start, at("2026-12-16T10:00:00Z"));
  // Still running at 10:05: it ends at 10:20, not 10:00.
  const w = upcomingWindows(a, at("2026-12-16T10:05:00Z"), 1)[0];
  assert.deepEqual([w.active, w.end], [true, at("2026-12-16T10:20:00Z")]);
});

test("an earlier return moves windows earlier, notices included; other regions, typos and no entry change nothing", () => {
  const [k] = timerRules([kaira], "global-eu", back("2026-12-16T09:00:00Z")); // 30 min early
  assert.equal(upcomingWindows(k, at("2026-12-16T08:30:00Z"), 1)[0].start, at("2026-12-16T08:30:00Z"));
  const seen = new Set<number>();
  assert.deepEqual(eventNotice([k], at("2026-12-16T11:20:00Z"), 10 * 60e3, seen).due.map((d) => d.start), [at("2026-12-16T11:30:00Z")]);
  const usual = (online: ReturnType<typeof back>) => upcomingWindows(timerRules([kaira], "global-eu", online)[0], at("2026-12-16T08:30:00Z"), 1)[0].start;
  assert.equal(usual([]), at("2026-12-16T09:00:00Z"));
  assert.equal(usual(back("2026-12-16T09:00:00Z", "NA")), at("2026-12-16T09:00:00Z"));
  assert.equal(usual(back("2026-12-17T10:00:00Z")), at("2026-12-16T09:00:00Z"), "over a day after the reset");
  assert.equal(usual(back("2026-12-16T09:30:00Z")), at("2026-12-16T09:00:00Z"), "the usual return");
  // NA: the return counts from the NA reset (09:00 New York = 14:00 UTC), the windows keep Europe/Berlin.
  const [na] = timerRules([kaira], "us-na", back("2026-12-16T16:00:00Z", "NA")); // usual 15:30 UTC, 30 min late
  assert.equal(upcomingWindows(na, at("2026-12-16T15:00:00Z"), 1)[0].start, at("2026-12-16T15:30:00Z"));
});

test("field boss without death tracking (not boss mode): a presumed kill at the fight's end; a seen death is observed", () => {
  const now = t0;
  const pve = { ...kill(KORIN, now - 10 * m), mode: "pve", killed: undefined };
  const [r] = fieldBossRespawns([pve], now);
  assert.deepEqual([r.presumed, r.killedAt, r.respawnAt], [true, now - 10 * m, now + 50 * m]);
  assert.equal(fieldBossRespawns([kill(KORIN, now - 10 * m)], now)[0].presumed, false);
  // The newest wins, whichever kind.
  const [n] = fieldBossRespawns([kill(KORIN, now - 30 * m), pve], now);
  assert.deepEqual([n.presumed, n.killedAt], [true, now - 10 * m]);
});

test("a moved window never leaves its week, and a later week's window is not skipped for an earlier moved one", () => {
  const hourly: GameEvent = { ...rule("watcher-kaira", { kind: "minuteOfHour", minutes: [30] }, 0), timezone: "Europe/Berlin" };
  // 60 min early: the first window of the week would land before the reset (servers down): dropped, no duplicate.
  const [early] = timerRules([hourly], "global-eu", back("2026-12-16T08:30:00Z"));
  const starts = upcomingWindows(early, at("2026-12-16T07:00:00Z"), 4).map((w) => new Date(w.start).toISOString());
  assert.deepEqual(starts, ["2026-12-16T07:30:00.000Z", "2026-12-16T08:30:00.000Z", "2026-12-16T09:30:00.000Z", "2026-12-16T10:30:00.000Z"]);
  // 90 min late, one window asked for just after the reset: 08:30 moved to 10:00.
  const [late] = timerRules([hourly], "global-eu", back("2026-12-16T11:00:00Z"));
  assert.equal(upcomingWindows(late, at("2026-12-16T07:45:00Z"), 1)[0].start, at("2026-12-16T10:00:00Z"));
  // Last week's anchor, 90 min late: 05:30 moves to 07:00, its 06:30 and 07:30 would cross the reset and are dropped;
  // the new week's 08:30 (no anchor yet) follows.
  const [prev] = timerRules([hourly], "global-eu", back("2026-12-09T11:00:00Z"));
  assert.deepEqual(upcomingWindows(prev, at("2026-12-16T06:00:00Z"), 2).map((w) => w.start), [at("2026-12-16T07:00:00Z"), at("2026-12-16T08:30:00Z")]);
});

test("the usual return is 10:30 server time all year: 09:30 UTC in winter, 08:30 UTC in summer", () => {
  const [w] = timerRules([argo], "global-eu", back("2026-07-15T08:30:00Z")); // summer: on time
  assert.equal(w.shifts, undefined);
  const [late] = timerRules([argo], "global-eu", back("2026-07-15T08:50:00Z"));
  assert.equal(upcomingWindows(late, at("2026-07-15T08:00:00Z"), 1)[0].start, at("2026-07-15T08:50:00Z"));
  const [winter] = timerRules([argo], "global-eu", back("2026-12-16T09:30:00Z"));
  assert.equal(winter.shifts, undefined);
});
