// PVP MOD: kills and Abyss Points paired. Run: node --test tests/pvp.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { addGain, addKills, closeSession, newSeason, PVP_V, readPvpStore, seasonTotals, sessionTotals, totals, withRows, type PvpRow } from "../src/dashboard/pvpLog.ts";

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

test("your deaths are their own rows; the same kill seen again after a zone change counts once", () => {
  let rows: PvpRow[] = [];
  rows = addKills(rows, [{ victim_id: 5, name: "Enemy", ts: 1000 }]);
  // New zone, new id, same death within the window.
  rows = addKills(rows, [{ victim_id: 77, name: "Enemy", ts: 1500 }]);
  rows = addKills(rows, [{ victim_id: 9, name: "Enemy", ts: 2000, died: true }]);
  // Unknown names are never merged; a later kill of the same player counts.
  rows = addKills(rows, [{ victim_id: 6, name: null, ts: 2100 }, { victim_id: 7, name: null, ts: 2100 }, { victim_id: 5, name: "Enemy", ts: 60000 }]);
  assert.deepEqual(rows.map((r) => [r.kind, r.victim_id]), [["kill", 5], ["kill", 7], ["kill", 6], ["death", 9], ["kill", 5]]);
  // A gain never goes to a death.
  rows = addGain(rows.filter((r) => r.kind === "death"), 100, 2050);
  assert.deepEqual(rows.map((r) => r.kind), ["assist", "death"]);
  assert.deepEqual(totals(rows), { kills: 0, assists: 1, deaths: 1, ap: 100 });
});

test("sessions and seasons are saved; Reset closes a session, New season closes the season", () => {
  let s = readPvpStore(null, 0)!;
  s = withRows(s, addKills([], [{ victim_id: 1, name: "A", ts: 10 }]));
  s = withRows(s, addGain(s.rows, 50, 20));
  // Restart: the window reads it back, and new rows get new keys.
  s = readPvpStore(JSON.stringify(s), 30)!;
  s = withRows(s, addKills(s.rows, [{ victim_id: 2, name: "B", ts: 40, died: true }]));
  assert.equal(new Set(s.rows.map((r) => r.key)).size, s.rows.length);
  s = closeSession(s, 100);
  assert.deepEqual(s.sessions, [{ start: 0, end: 100, kills: 1, assists: 0, deaths: 1, ap: 50 }]);
  assert.equal(closeSession(s, 150).sessions.length, 1, "an empty session is not saved");
  s = withRows(s, addKills(s.rows, [{ victim_id: 3, name: "C", ts: 120 }]));
  assert.deepEqual(seasonTotals(s), { kills: 2, assists: 0, deaths: 1, ap: 50 });
  s = newSeason(s, 200);
  assert.deepEqual(s.seasons, [{ start: 0, end: 200, kills: 2, assists: 0, deaths: 1, ap: 50 }]);
  assert.equal(s.sessions.length, 2);
  assert.deepEqual(seasonTotals(s), { kills: 0, assists: 0, deaths: 0, ap: 0 });
});

test("a broken or newer store is not used", () => {
  assert.equal(readPvpStore("{cut", 0), null);
  assert.equal(readPvpStore(`{"v":${PVP_V + 1},"seasonStart":0,"start":0,"rows":[],"sessions":[],"seasons":[]}`, 0), null);
  assert.equal(readPvpStore('{"v":1,"seasonStart":0,"start":0,"rows":[]}', 0), null);
});

test("rows dropped past the cap still count in the session, the season and the closed session", () => {
  let s = readPvpStore(null, 0)!;
  for (let i = 0; i < 501; i++) s = withRows(s, addGain(addKills(s.rows, [{ victim_id: i, name: `P${i}`, ts: i * 10_000 }]), 100, i * 10_000 + 60));
  assert.equal(s.rows.length, 500);
  assert.deepEqual(sessionTotals(s), { kills: 501, assists: 0, deaths: 0, ap: 50_100 });
  assert.equal(seasonTotals(s).ap, 50_100);
  const again = readPvpStore(JSON.stringify(s), 1)!;
  assert.deepEqual(sessionTotals(again), sessionTotals(s));
  const closed = closeSession(again, 2);
  assert.equal(closed.carry, undefined);
  assert.equal(closed.sessions.at(-1)!.kills, 501);
  assert.equal(seasonTotals(closed).ap, 50_100);
});
