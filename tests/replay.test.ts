import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFightReplay, replayCountAt, replayDamageSeries } from "../src/dashboard/pages/combat/replay.ts";

const death = { actorId: 7, atMs: 7600, killer: "Boss", skill: "Strike", damage: 900 };

test("rebuilds recorded damage, preserves simultaneous hits and keeps deaths after active combat", () => {
  const replay = buildFightReplay({
    durationMs: 3000,
    details: {
      skills: [
        { actorId: 7, name: "First", time: 3, dmg: 650, hitTimestamps: [5000, 1000, 1000], hitDamages: [400, 100, 150] },
        { actorId: 9, name: "Second", time: 1, dmg: 500, hitTimestamps: [2400], hitDamages: [500] },
      ],
    },
    deaths: [death],
  });

  assert.equal(replay.durationMs, 7600);
  assert.deepEqual(replay.events.map((event) => [event.atMs, event.kind, event.damage]), [
    [1000, "hit", 100], [1000, "hit", 150], [2400, "hit", 500], [5000, "hit", 400], [7600, "death", 900],
  ]);
  assert.equal(replayCountAt(replay.events, 999), 0);
  assert.equal(replayCountAt(replay.events, 1000), 2);
  assert.equal(replayCountAt(replay.events, 7600), 5);
  const ownTrack = replay.tracks.get(7)!;
  assert.equal(ownTrack[replayCountAt(ownTrack, 2000) - 1].damage, 250);
  assert.deepEqual(ownTrack.at(-1), { atMs: 7600, damage: 650, hits: 3, measuredHits: 3, deaths: 1 });
  assert.equal(replay.estimates, false);
  assert.equal(replay.incomplete, false);

  const series = replayDamageSeries(replay.events, replay.durationMs);
  const recoveredDamage = series.reduce((sum, dps) => sum + dps * (replay.durationMs / series.length / 1000), 0);
  assert.ok(Math.abs(recoveredDamage - 1150) < 1e-8, "Fatal incoming damage is not a recorded outgoing hit");
});

test("legacy logs estimate values without assigning untimed damage to the observed hits", () => {
  const replay = buildFightReplay({
    durationMs: 10000,
    details: { skills: [
      { actorId: 7, name: "Legacy", time: 4, dmg: 800, hitTimestamps: [0, 1000] },
      { actorId: 7, name: "Missing", time: 2, dmg: 400 },
      { actorId: 7, name: "Invalid", time: 2, dmg: 100, hitTimestamps: [-1, Number.NaN] },
    ] },
  });
  assert.equal(replay.durationMs, 10000);
  assert.equal(replay.estimates, true);
  assert.equal(replay.incomplete, true);
  assert.equal(replayCountAt(replay.events, 0), 1);
  assert.deepEqual(replay.events.map((event) => event.damage), [200, 200]);
  assert.equal(replay.tracks.get(7)?.at(-1)?.damage, 400);
});

test("keeps hits with unknown damage distinct from true zero and handles fights without timed events", () => {
  const empty = buildFightReplay({ durationMs: 600, details: { skills: [] } });
  assert.equal(empty.events.length, 0);
  assert.equal(replayCountAt(empty.events, 0), 0);

  const replay = buildFightReplay({
    durationMs: 0,
    details: { skills: [
      { actorId: 7, name: "Unknown", time: 1, dmg: Number.NaN, hitTimestamps: [0] },
      { actorId: 7, name: "Zero", time: 1, dmg: 0, hitTimestamps: [100], hitDamages: [0] },
    ] },
  });
  assert.equal(replay.durationMs, 100);
  assert.deepEqual(replay.events.map((event) => event.damage), [null, 0]);
  assert.equal(replay.tracks.get(7)?.[0].measuredHits, 0);
  assert.equal(replay.tracks.get(7)?.[1].measuredHits, 1);
  assert.equal(replay.incomplete, true);
});
