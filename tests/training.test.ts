// Trainer goals, series and personal best. Run: node --test tests/training.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { addAttempt, goalKey, MAX_ATTEMPTS, personalBest, reached, readTrainingStore, series, TRAINING_V, type Attempt, type TrainingStore } from "../src/dashboard/training.ts";

const empty = (): TrainingStore => ({ v: TRAINING_V, goal: { kind: "free" }, attempts: [] });
const att = (over: Partial<Attempt>): Attempt => ({ at: 0, who: "Nazario", job: "Gladiator", goal: "t60", dmg: 0, dps: 100, ms: 60000, target: "Dummy", ...over });

test("goals stop at the time or at the damage; free never does", () => {
  assert.equal(reached({ kind: "time", sec: 60 }, { dmg: 0, ms: 59999 }), false);
  assert.equal(reached({ kind: "time", sec: 60 }, { dmg: 0, ms: 60000 }), true);
  assert.equal(reached({ kind: "dmg", amount: 1e6 }, { dmg: 999999, ms: 1e9 }), false);
  assert.equal(reached({ kind: "dmg", amount: 1e6 }, { dmg: 1e6, ms: 1 }), true);
  assert.equal(reached({ kind: "free" }, { dmg: 1e12, ms: 1e12 }), false);
  assert.deepEqual([goalKey({ kind: "free" }), goalKey({ kind: "time", sec: 180 }), goalKey({ kind: "dmg", amount: 5e6 })], ["free", "t180", "d5000000"]);
});

test("the personal best is per character, class and goal", () => {
  let s = empty();
  let r = addAttempt(s, att({ dps: 100 }));
  assert.equal(r.best, true);
  s = r.store;
  r = addAttempt(s, att({ dps: 90 }));
  assert.equal(r.best, false);
  s = r.store;
  // Another class, another goal, another character: each its own best.
  assert.equal(addAttempt(s, att({ dps: 50, job: "Cleric" })).best, true);
  assert.equal(addAttempt(s, att({ dps: 50, goal: "free" })).best, true);
  assert.equal(addAttempt(s, att({ dps: 50, who: "Alt" })).best, true);
  r = addAttempt(s, att({ dps: 120 }));
  assert.equal(r.best, true);
  assert.equal(personalBest(r.store, "Nazario", "Gladiator", "t60")?.dps, 120);
  assert.equal(personalBest(r.store, "Nazario", "Gladiator", "d1"), undefined);
});

test("the series is this trainer's attempts, oldest first; old attempts drop past the cap", () => {
  let s = empty();
  s = addAttempt(s, att({ at: 1, dps: 1 })).store;
  s = addAttempt(s, att({ at: 10, dps: 2 })).store;
  s = addAttempt(s, att({ at: 11, dps: 3, goal: "free" })).store;
  s = addAttempt(s, att({ at: 12, dps: 4 })).store;
  assert.deepEqual(series(s, "Nazario", "Gladiator", "t60", 10).map((a) => a.dps), [2, 4]);
  for (let i = 0; i < MAX_ATTEMPTS + 5; i++) s = addAttempt(s, att({ at: 100 + i })).store;
  assert.equal(s.attempts.length, MAX_ATTEMPTS);
  assert.equal(s.attempts[0].at, 105);
});

test("the store survives restarts; broken, newer or odd goals are handled", () => {
  const s = addAttempt({ ...empty(), goal: { kind: "dmg", amount: 5e6 } }, att({})).store;
  assert.deepEqual(readTrainingStore(JSON.stringify(s)), s);
  assert.deepEqual(readTrainingStore(null), empty());
  assert.equal(readTrainingStore("{cut"), null);
  assert.equal(readTrainingStore(`{"v":${TRAINING_V + 1},"goal":{"kind":"free"},"attempts":[]}`), null);
  assert.deepEqual(readTrainingStore('{"v":1,"goal":{"kind":"time","sec":-5},"attempts":[]}')?.goal, { kind: "free" });
});
