// Activities store (multi-character checklist). Run: node --test tests/tasks.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastDailyReset, lastWeeklyReset, nextDailyReset, nextWeeklyReset } from "../src/dashboard/pages/organizer/resets.ts";
import {
  addTask,
  counterSnapshot,
  counterText,
  isDone,
  ownsCounters,
  readTasks,
  readTicks,
  removeTask,
  tick,
  type Task,
} from "../src/dashboard/pages/organizer/tasks.ts";

const at = (iso: string) => new Date(iso);
const ms = (iso: string) => at(iso).getTime();

test("EU resets at 08:00 UTC, NA at 09:00 New York time", () => {
  assert.equal(nextDailyReset(at("2026-12-13T07:30:00Z"), "global-eu").toISOString(), "2026-12-13T08:00:00.000Z");
  assert.equal(nextDailyReset(at("2026-12-13T07:30:00Z"), "us-na").toISOString(), "2026-12-13T14:00:00.000Z"); // EST
  assert.equal(nextDailyReset(at("2026-07-01T07:30:00Z"), "us-na").toISOString(), "2026-07-01T13:00:00.000Z"); // EDT
  // Late evening in New York is already the next UTC day: the reset is still New York's next morning.
  assert.equal(nextDailyReset(at("2026-12-14T03:00:00Z"), "us-na").toISOString(), "2026-12-14T14:00:00.000Z");
  // Unknown region: EU's.
  assert.equal(nextDailyReset(at("2026-12-13T07:30:00Z"), "kr").toISOString(), "2026-12-13T08:00:00.000Z");
});

test("a daily tick lasts until the region's next daily reset", () => {
  const ticked = ms("2026-12-13T07:59:00Z");
  assert.equal(isDone("daily", ticked, at("2026-12-13T07:59:59Z"), "global-eu"), true);
  assert.equal(isDone("daily", ticked, at("2026-12-13T08:00:00Z"), "global-eu"), false);
  // The same tick on an NA character: its day runs from 14:00 UTC the day before to 14:00 UTC.
  assert.equal(isDone("daily", ticked, at("2026-12-13T13:59:59Z"), "us-na"), true);
  assert.equal(isDone("daily", ticked, at("2026-12-13T14:00:00Z"), "us-na"), false);
});

test("NA's weekly reset follows US daylight saving (starts Sunday 2027-03-14)", () => {
  assert.equal(lastWeeklyReset(at("2027-03-16T12:00:00Z"), "us-na").toISOString(), "2027-03-10T14:00:00.000Z");
  assert.equal(nextWeeklyReset(at("2027-03-16T12:00:00Z"), "us-na").toISOString(), "2027-03-17T13:00:00.000Z");
  assert.equal(lastDailyReset(at("2027-03-14T13:30:00Z"), "us-na").toISOString(), "2027-03-14T13:00:00.000Z");
  assert.equal(lastDailyReset(at("2027-03-14T12:59:00Z"), "us-na").toISOString(), "2027-03-13T14:00:00.000Z");
  // On the reset Wednesday itself, before and at the hour.
  assert.equal(lastWeeklyReset(at("2027-03-17T12:59:00Z"), "us-na").toISOString(), "2027-03-10T14:00:00.000Z");
  assert.equal(lastWeeklyReset(at("2027-03-17T13:00:00Z"), "us-na").toISOString(), "2027-03-17T13:00:00.000Z");
});

test("the weekly reset stays Wednesday 08:00 UTC across the summer time changes", () => {
  // Summer time ended Sunday 2026-10-25 and starts Sunday 2027-03-28 in Europe: the UTC instant does not move.
  assert.equal(lastWeeklyReset(at("2026-10-27T12:00:00Z"), "global-eu").toISOString(), "2026-10-21T08:00:00.000Z");
  assert.equal(lastWeeklyReset(at("2026-10-28T08:00:00Z"), "global-eu").toISOString(), "2026-10-28T08:00:00.000Z");
  assert.equal(lastWeeklyReset(at("2027-03-30T08:00:00Z"), "global-eu").toISOString(), "2027-03-24T08:00:00.000Z");
  const ticked = ms("2026-10-26T20:00:00Z"); // Monday, after the change
  assert.equal(isDone("weekly", ticked, at("2026-10-28T07:59:59Z"), "global-eu"), true);
  assert.equal(isDone("weekly", ticked, at("2026-10-28T08:00:00Z"), "global-eu"), false);
  assert.equal(lastDailyReset(at("2027-03-28T09:00:00Z"), "global-eu").toISOString(), "2027-03-28T08:00:00.000Z");
});

test("two alts tick independently, by character id", () => {
  let ticks = tick({}, "c1", "t1", true, 1000);
  ticks = tick(ticks, "c2", "t2", true, 2000);
  assert.deepEqual(ticks, { c1: { t1: 1000 }, c2: { t2: 2000 } });
  ticks = tick(ticks, "c1", "t1", false, 3000);
  assert.deepEqual(ticks, { c1: {}, c2: { t2: 2000 } });
});

test("custom and seasonal tasks survive a restart and stay done until unticked", () => {
  let tasks: Task[] = addTask([], "  Farm Kaisinel set  ", "custom", "high");
  tasks = addTask(tasks, "   ", "daily"); // blank: not added
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].name, "Farm Kaisinel set");
  const ticks = tick({}, "c1", tasks[0].id, true, ms("2026-01-01T00:00:00Z"));
  // Through the settings (strings) and back, as after closing the app.
  const [tasksAgain, ticksAgain] = [readTasks(JSON.stringify(tasks)), readTicks(JSON.stringify(ticks))];
  assert.deepEqual(tasksAgain, tasks);
  assert.equal(isDone("custom", ticksAgain.c1[tasks[0].id], at("2026-12-13T12:00:00Z"), "global-eu"), true);
  assert.equal(isDone("seasonal", ticksAgain.c1[tasks[0].id], at("2026-12-13T12:00:00Z")), true);
  const [left, leftTicks] = removeTask(tasksAgain, ticksAgain, tasks[0].id);
  assert.deepEqual(left, []);
  assert.deepEqual(leftTicks, { c1: {} });
});

test("old, missing or hand-edited data reads as nothing, never throws", () => {
  for (const raw of [undefined, null, "", "{", "42", "null"]) {
    assert.deepEqual(readTasks(raw), []);
    assert.deepEqual(readTicks(raw), {});
    assert.deepEqual(counterSnapshot(raw), { values: {} });
  }
  assert.deepEqual(readTasks('[{"id":"a","name":"ok","cycle":"daily","priority":"low"},{"id":"b","name":"x","cycle":"yearly","priority":"low"},7]'), [
    { id: "a", name: "ok", cycle: "daily", priority: "low" },
  ]);
  assert.deepEqual(readTicks('{"c1":{"a":5,"b":"x"},"c2":3}'), { c1: { a: 5 } });
  // A save from before 0.99 has no time: the values stay, when they were read is not known.
  assert.deepEqual(counterSnapshot('{"101":[0,9],"60000001":[85,370]}'), { values: { "101": [0, 9], "60000001": [85, 370] } });
  assert.deepEqual(counterSnapshot('{"101":[0,9],"at":1765620000000,"8":"bad"}'), { values: { "101": [0, 9] }, at: 1765620000000 });
});

test("a counter not known is '–', not 0; no cap shows no max", () => {
  assert.equal(counterText(undefined, 14), "–");
  assert.equal(counterText([0, 9], 14), "0 (+9) / 14");
  assert.equal(counterText([2, 2], null), "2 (+2)");
  assert.equal(counterText([0, 0], 840), "0 (+0) / 840");
});

test("a name shared by two characters shows its counters on one of them only", () => {
  const list = [{ id: "eu", name: "Angs" }, { id: "na", name: "angs " }, { id: "x", name: "Other" }];
  assert.equal(ownsCounters(list, list[2], []), true);
  assert.equal(ownsCounters(list, list[0], [undefined, "na"]), false);
  assert.equal(ownsCounters(list, list[1], [undefined, "na"]), true);
  assert.equal(ownsCounters(list, list[0], ["eu", "na"]), true);
  assert.equal(ownsCounters(list, list[0], ["x"]), false); // neither twin in game nor active: nobody's
});
