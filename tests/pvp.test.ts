// PVP MOD: kills and Abyss Points paired. Run: node --test tests/pvp.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { addGain, addKills, type PvpRow } from "../src/dashboard/pvpLog.ts";

// packets_20261129_231712 (NanaMaIefica, Abyss), ms of the day. Her notes: 222178 at start, then assist 222275,
// kill 223204, kill 223366, kill 223576, assist 223920, "kill" 224568 (the game's final hit there is another player's).
const at = (hms: string) => {
  const [h, m, s] = hms.split(":").map(Number);
  return ((h * 60 + m) * 60 + s) * 1000;
};
const kill = (victim_id: number, hms: string) => ({ victim_id, name: null, ts: at(hms) });

test("each gain goes to its kill, or is an assist", () => {
  let rows: PvpRow[] = [];
  let total = 222178;
  const ap = (next: number, hms: string) => {
    rows = addGain(rows, next - total, at(hms));
    total = next;
  };
  ap(222275, "23:19:59.313");
  rows = addKills(rows, [kill(9931, "23:21:04.180")]);
  ap(223188, "23:21:04.245");
  ap(223204, "23:21:04.580");
  rows = addKills(rows, [kill(11529, "23:22:58.579")]);
  ap(223366, "23:22:58.634");
  rows = addKills(rows, [kill(10282, "23:23:52.218")]);
  ap(223576, "23:23:52.279");
  ap(223920, "23:24:29.730");
  ap(224560, "23:25:11.478");
  ap(224565, "23:25:16.729");
  ap(224568, "23:25:16.729");

  const seen = rows.map((r) => [r.kind, r.victim_id, r.ap]).reverse();
  assert.deepEqual(seen, [
    ["assist", undefined, 97],
    ["kill", 9931, 929],
    ["kill", 11529, 162],
    ["kill", 10282, 210],
    ["assist", undefined, 344],
    ["assist", undefined, 640],
    ["assist", undefined, 8],
  ]);
  assert.equal(rows.reduce((n, r) => n + (r.ap ?? 0), 0), 224568 - 222178);
});

test("a kill with no gain yet keeps waiting; a late gain is an assist", () => {
  let rows = addKills([], [kill(1, "10:00:00.000")]);
  assert.equal(rows[0].ap, undefined);
  rows = addGain(rows, 50, at("10:00:05.000"));
  assert.deepEqual(rows.map((r) => [r.kind, r.ap]), [["assist", 50], ["kill", undefined]]);
});
