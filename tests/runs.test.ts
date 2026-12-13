// Dungeon runs. Run: node --test tests/runs.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { assignRuns, readRunStore, RUN_GAP, RUNS_V, type RunStore } from "../src/dashboard/runs.ts";

const db = {
  dungeons: [
    { dungeon_id: "600001", name: "Krao Cave", type_label: "Expedition" },
    { dungeon_id: "600002", name: "Fire Temple", type_label: "Expedition" },
    { dungeon_id: "1004", name: "Wraith Giselle", type_label: "Nightmare" },
  ],
  bosses: [
    { dungeon_id: "600001", boss_index: 1, monster_id: "2300104", name: "Enhanced Harcon" },
    { dungeon_id: "600001", boss_index: 2, monster_id: null, name: "Krao" },
    { dungeon_id: "600002", boss_index: 1, monster_id: null, name: "Kromede" },
  ],
};
const MIN = 60e3;
let n = 0;
const fight = (bossName: string, at: number, extra: object = {}) => ({ id: `f${n++}`, bossName, startTimeMs: at, durationMs: 2 * MIN, mobCode: 0, mode: "boss", ...extra });
/** The backend lists the newest first. */
const newest = <T extends { startTimeMs: number }>(fs: T[]) => [...fs].sort((a, b) => b.startTimeMs - a.startTimeMs);
const empty = (): RunStore => ({ v: RUNS_V, runs: [] });

test("one dungeon's bosses within the gap are one run, by monster id or by name", () => {
  const a = fight("Harcon (any name)", 0, { mobCode: 2300104 });
  const b = fight("Krao", 20 * MIN);
  const { byFight, store, changed } = assignRuns(newest([a, b]), db, empty());
  assert.equal(changed, true);
  assert.equal(store.runs.length, 1);
  assert.deepEqual(store.runs[0].fightIds, [a.id, b.id]);
  const run = byFight.get(b.id)!;
  assert.equal(byFight.get(a.id), run);
  assert.equal(run.dungeon, "Krao Cave");
  assert.deepEqual(run.bosses, { "Harcon (any name)": 1, Krao: 2 });
});

test("a long pause or another dungeon starts a new run; field bosses in between do not break one", () => {
  const a = fight("Krao", 0);
  const field = fight("Some Field Boss", 5 * MIN);
  const b = fight("Krao", 10 * MIN);
  const c = fight("Krao", 12 * MIN + RUN_GAP + 1);
  const d = fight("Kromede", 2 * RUN_GAP + 30 * MIN);
  const { store, byFight } = assignRuns(newest([a, field, b, c, d]), db, empty());
  assert.deepEqual(store.runs.map((r) => r.fightIds), [[a.id, b.id], [c.id], [d.id]]);
  assert.equal(byFight.has(field.id), false);
});

test("a Nightmare is found by its dungeon's name, which is the boss's", () => {
  const a = fight("Wraith Giselle", 0);
  const { store } = assignRuns([a], db, empty());
  assert.equal(store.runs[0].dungeon, "Wraith Giselle");
  assert.equal(store.runs[0].kind, "Nightmare");
});

test("training, PVE and pre-mode training fights never join a run", () => {
  const fs = [fight("Krao", 0, { mode: "train" }), fight("Krao", MIN, { mode: "pve" }), fight("Krao", 2 * MIN, { mode: "", isTrain: true })];
  assert.equal(assignRuns(newest(fs), db, empty()).store.runs.length, 0);
});

test("saved runs keep their fights and their id; a new fight joins the run before it", () => {
  const a = fight("Krao", 0);
  const b = fight("Krao", 10 * MIN);
  const first = assignRuns(newest([a, b]), db, empty()).store;
  const again = assignRuns(newest([a, b]), db, first);
  assert.equal(again.changed, false);
  const c = fight("Krao", 20 * MIN);
  const next = assignRuns(newest([a, b, c]), db, first);
  assert.equal(next.changed, true);
  assert.equal(next.store.runs[0].id, first.runs[0].id);
  assert.deepEqual(next.store.runs[0].fightIds, [a.id, b.id, c.id]);
});

test("a saved run outlives the game data that formed it, and a fight unknown today is tried again later", () => {
  const a = fight("Krao", 0);
  const b = fight("Mystery Boss", 5 * MIN);
  const first = assignRuns(newest([a, b]), db, empty()).store;
  assert.deepEqual(first.runs[0].fightIds, [a.id]);
  const noData = { dungeons: [], bosses: [] };
  assert.equal(assignRuns(newest([a, b]), noData, first).byFight.get(a.id)?.dungeon, "Krao Cave");
  const better = { ...db, bosses: [...db.bosses, { dungeon_id: "600001", boss_index: 3, monster_id: null, name: "Mystery Boss" }] };
  assert.deepEqual(assignRuns(newest([a, b]), better, first).store.runs[0].fightIds, [a.id, b.id]);
});

test("deleted fights leave their run, and an empty run goes", () => {
  const a = fight("Krao", 0);
  const b = fight("Kromede", 2 * RUN_GAP);
  const first = assignRuns(newest([a, b]), db, empty()).store;
  const res = assignRuns([b], db, first);
  assert.equal(res.changed, true);
  assert.deepEqual(res.store.runs.map((r) => r.fightIds), [[b.id]]);
});

test("the store file: missing is empty, broken or from a newer app is not used", () => {
  assert.deepEqual(readRunStore(null), { v: RUNS_V, runs: [] });
  assert.deepEqual(readRunStore('{"v":1,"runs":[{"id":"run_1","dungeon":"X","kind":"","fightIds":["a"]}]}')?.runs.length, 1);
  assert.equal(readRunStore("{cut"), null);
  assert.equal(readRunStore(`{"v":${RUNS_V + 1},"runs":[]}`), null);
  assert.equal(readRunStore('{"v":1}'), null);
});

test("a fight that comes back, or a boss the game data learns late, joins its run instead of a new one", () => {
  const a = fight("Krao", 0);
  const b = fight("Krao", 10 * MIN);
  const c = fight("Krao", 20 * MIN);
  const full = assignRuns(newest([a, b, c]), db, empty()).store;
  // a's file unreadable for one read, then back.
  const without = assignRuns(newest([b, c]), db, full).store;
  const back = assignRuns(newest([a, b, c]), db, without);
  assert.deepEqual(back.store.runs.map((r) => r.fightIds), [[a.id, b.id, c.id]]);
  // A first boss unknown to the game data at first.
  const x = fight("Late Boss", 30 * MIN + RUN_GAP);
  const y = fight("Krao", 40 * MIN + RUN_GAP);
  const before = assignRuns(newest([x, y]), db, empty()).store;
  const later = { ...db, bosses: [...db.bosses, { dungeon_id: "600001", boss_index: 3, monster_id: null, name: "Late Boss" }] };
  const after = assignRuns(newest([x, y]), later, before).store;
  assert.deepEqual(after.runs.map((r) => r.fightIds), [[x.id, y.id]]);
  assert.equal(new Set(after.runs.map((r) => r.id)).size, after.runs.length);
});

test("run ids stay unique when two runs start in the same millisecond", () => {
  const a = fight("Krao", 0);
  const b = fight("Kromede", 0);
  const ids = assignRuns(newest([a, b]), db, empty()).store.runs.map((r) => r.id);
  assert.equal(new Set(ids).size, 2);
});

test("a store of the wrong shape is not used", () => {
  for (const bad of ['{"v":1,"runs":[{}]}', '{"v":1,"runs":[null]}', '{"v":1,"runs":[{"id":"r","dungeon":"X","fightIds":"abc"}]}']) assert.equal(readRunStore(bad), null);
});
