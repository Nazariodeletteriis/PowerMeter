import assert from "node:assert/strict";
import { test } from "node:test";
import { arenaBox, buildArenaTracks, buildFightReplay, deadAt, replayCountAt, replayDamageSeries, spotAt } from "../src/dashboard/pages/combat/replay.ts";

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

test("places actors by straight lines, cuts onto teleports and holds still through gaps and after the end", () => {
  const [walker] = buildArenaTracks([{ actorId: 1, points: [[0, 0, 0], [200, 150, 0], [400, 150, 0], [400, 9000, 0], [10400, 9300, 0]], jumps: [3] }]);
  const at = (atMs: number) => {
    const { x, y } = spotAt(walker.spots, atMs);
    return { x, y };
  };
  assert.deepEqual(at(0), { x: 0, y: 0 });
  assert.deepEqual(at(100), { x: 75, y: 0 });
  assert.deepEqual(at(300), { x: 150, y: 0 }, "Standing between two equal places");
  assert.equal(at(400).x, 9000, "Equal times resolve to the later place");
  assert.equal(at(399).x, 150, "No sliding into a teleport");
  // 3 m at run speed takes 400 ms: the first 9.6 s of the 10 s gap are spent still.
  assert.equal(at(9900).x, 9000);
  assert.equal(at(10200).x, 9150);
  assert.deepEqual(at(60000), { x: 9300, y: 0 });
});

test("an actor lies dead from its death until its next place, whatever hits land meanwhile", () => {
  const tracks = buildArenaTracks(
    [{ actorId: 1, points: [[0, 0, 0], [1000, 10, 0], [5000, 10, 0]] }, { actorId: 2, points: [[0, 5, 5], [Number.NaN, 1, 1]] }, { actorId: 3, points: [] }],
    [{ actorId: 1, atMs: 1500 }, { actorId: 2, atMs: 100 }, { actorId: 9, atMs: 0 }],
  );
  assert.deepEqual(tracks.map((track) => [track.actorId, track.spots.length]), [[1, 3], [2, 1]]);
  const [one, two] = tracks;
  assert.equal(deadAt(one.dead, 1499), false);
  assert.equal(deadAt(one.dead, 1500), true);
  assert.equal(deadAt(one.dead, 4999), true);
  assert.equal(deadAt(one.dead, 5000), false);
  assert.equal(deadAt(two.dead, 1e9), true, "Never seen again: dead to the end");
});

test("the arena is a square around the places that ignores rare stragglers", () => {
  const spread = Array.from({ length: 400 }, (_, k) => [k * 10, (k % 20) * 100, Math.floor(k / 20) * 50]);
  const [track] = buildArenaTracks([{ actorId: 1, points: [...spread, [5000, 900000, 0]] }]);
  const box = arenaBox([track])!;
  assert.ok(Math.abs(box.side - 2000 * 1.12) < 1e-9, "Min side 20 m plus margins");
  assert.ok(Math.abs(box.x + box.side / 2 - 950) < 1e-9 && Math.abs(box.y + box.side / 2 - 475) < 1e-9);
  assert.equal(arenaBox([]), undefined);
  const still = arenaBox(buildArenaTracks([{ actorId: 1, points: [[0, 300, 300]] }]))!;
  assert.deepEqual([still.x + still.side / 2, still.y + still.side / 2], [300, 300]);
});
