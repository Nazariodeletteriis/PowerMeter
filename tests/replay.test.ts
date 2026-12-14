import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import {
  arenaBox, bigHitsAt, bigHitThreshold, bossHpAt, bossTargetAt, buildArenaTracks, buildFightReplay, castsAt, damageAt, damagePrefix, deadAt,
  headingAt, marksAt, mechObject, mechSkill, objectsAt, playFrom, replayCountAt, replayDps, replayFeed, skillName, spotAt, takenAt,
  takenHits, takenMatrix, teamAt, trailAt, zoneAlpha, type FightScene,
} from "../src/dashboard/pages/combat/replay.ts";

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

  const { buckets } = replayDps(replay.events, replay.durationMs);
  const recovered = [...buckets.values()].flat().reduce((sum, v) => sum + v, 0);
  assert.equal(recovered, 1150, "Fatal incoming damage is not a recorded outgoing hit");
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
  // 3 m at 4.5 m/s takes 2/3 s: the rest of the 10 s gap is spent still.
  assert.equal(at(9700).x, 9000);
  assert.equal(Math.round(at(10200).x), 9210);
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

test("the arena frames the boss's way and most players around it, 40 to 160 m a side", () => {
  const spread = Array.from({ length: 400 }, (_, k) => [k * 10, (k % 20) * 100, Math.floor(k / 20) * 50]);
  const [track] = buildArenaTracks([{ actorId: 1, points: [...spread, [5000, 900000, 0]] }]);
  const box = arenaBox([track])!;
  assert.equal(box.side, 4000, "Min side 40 m");
  assert.equal(arenaBox([]), undefined);
  const still = arenaBox(buildArenaTracks([{ actorId: 1, points: [[0, 300, 300]] }]))!;
  assert.deepEqual([still.x + still.side / 2, still.y + still.side / 2], [300, 300]);

  // Boss walks 0 → 30 m on x; players stand 20 m off it; one straggler 500 m away is left out.
  const tracks = buildArenaTracks([
    { actorId: 9, points: [[0, 0, 0], [10000, 3000, 0]] },
    ...Array.from({ length: 40 }, (_, k) => ({ actorId: 100 + k, points: [[0, 1500, 2000] as [number, number, number]] })),
    { actorId: 99, points: [[0, 50000, 0]] },
  ]);
  const framed = arenaBox(tracks, 9, 10000)!;
  assert.deepEqual([framed.x + framed.side / 2, framed.y + framed.side / 2], [1500, 0]);
  assert.equal(framed.side, 2 * (2000 + 1000));
  const far = arenaBox(buildArenaTracks([{ actorId: 9, points: [[0, 0, 0], [10000, 90000, 0]] }]), 9, 10000)!;
  assert.equal(far.side, 16000, "Max side 160 m");
});

// Synthetic fixture (cm, ms): ids `boss` 1 and `player` 2.
const FIXTURE = {
  durationMs: 4000,
  details: { skills: [{ actorId: 2, name: "Fixture", time: 5, dmg: 900, hitTimestamps: [0, 500, 1000, 2000, 4000], hitDamages: [100, 100, 200, 300, 200] }] },
  deaths: [{ actorId: 2, atMs: 2600, killer: "Boss", skill: "Charge", damage: 100 }],
};

test("fixture: the boss stands still until it must run at 4.5 m/s to reach its next place", () => {
  const [boss] = buildArenaTracks([{ actorId: 1, points: [[0, 0, 0], [4000, 900, 0]] }]);
  assert.equal(spotAt(boss.spots, 2000).x, 0);
  assert.equal(spotAt(boss.spots, 3000).x, 450);
  assert.equal(spotAt(boss.spots, 4000).x, 900);
  const [jumper] = buildArenaTracks([{ actorId: 1, points: [[0, 0, 0], [4000, 900, 0]], jumps: [1] }]);
  assert.equal(spotAt(jumper.spots, 3999).x, 0, "A teleport is no slide");
  const trail = trailAt(boss.spots, 4000);
  assert.equal(trail.length, 13);
  assert.equal(trail[0].x, 0);
  assert.equal(trail[12].x, 900);
});

test("fixture: cumulative damage after seeks either way, DPS buckets and their smoothed curve", () => {
  const replay = buildFightReplay(FIXTURE);
  const prefix = damagePrefix(replay.events);
  const at = (ms: number) => damageAt(replay.events, prefix, ms);
  assert.equal(at(1000), 400);
  assert.equal(at(2000), 700);
  assert.equal(at(0), 100);
  assert.equal(at(4000), 900);
  assert.equal(at(1000), 400, "Seeking back gives the same value");
  const dps = replayDps(replay.events, replay.durationMs);
  assert.deepEqual(dps.buckets.get(2), [100, 100, 200, 0, 300, 0, 0, 200]);
  const smooth = dps.byActor.get(2)!;
  [200, 200, 800 / 3, 200, 300, 250, 150, 250].forEach((v, i) => assert.ok(Math.abs(smooth[i] - v) < 1e-9, `point ${i}`));
  assert.equal((at(4000) * 1000) / 4000, 225);
  assert.equal((at(4000) * 1000) / 3000, 300);
});

test("fixture: damage taken, death and return, the boss's target until the kill", () => {
  const scene: FightScene = { taken: [[2000, 2, 50, 77], [2600, 2, 100, 77]], casts: [[0, 1, 77, 1000, 2]] };
  const hits = takenHits(scene);
  assert.equal(takenAt(hits, 1999).get(2), undefined);
  assert.equal(takenAt(hits, 2000).get(2), 50);
  assert.equal(takenAt(hits, 2600).get(2), 150);
  const [player] = buildArenaTracks([{ actorId: 2, points: [[0, 1000, 2000], [3400, 1000, 2000]] }], FIXTURE.deaths);
  assert.equal(deadAt(player.dead, 2599), false);
  assert.equal(deadAt(player.dead, 2600), true);
  assert.equal(deadAt(player.dead, 3399), true);
  assert.equal(deadAt(player.dead, 3400), false);
  const players = new Set([2]);
  assert.equal(bossTargetAt(scene.casts, 1, players, 3000, 3100), 2);
  assert.equal(bossTargetAt(scene.casts, 1, players, 3100, 3100), undefined);
  assert.equal(bossTargetAt(scene.casts, 1, players, 3000, 3100), 2, "Back before the kill, the line is back");
  const feed = replayFeed({ scene: { ...scene, names: { 77: "Charge" } }, targetId: 1, deaths: FIXTURE.deaths }, [player], 3100);
  assert.deepEqual(feed.map((item) => [item.kind, item.atMs]), [["cast", 0], ["death", 2600], ["kill", 3100], ["return", 3400]]);
  const matrix = takenMatrix(hits, (code) => skillName({ names: { 77: "Charge" } }, undefined, code) ?? "#" + code, [{ actorId: 2, skillCode: 77 }]);
  assert.deepEqual(matrix.columns, ["Charge"]);
  assert.deepEqual(matrix.rows.map(([id, row]) => [id, row.total, row.counts[0], [...row.fatal]]), [[2, 150, 2, [0]]]);
});

test("the boss's HP: read from the game in steps, estimated from the damage without readings, zero from the kill", () => {
  assert.deepEqual(bossHpAt([[1000, 900], [2000, 600]], 1000, 0, 500), { hp: null, max: 1000, estimated: false }, "Not known before the first reading");
  assert.equal(bossHpAt([[1000, 900], [2000, 600]], 1000, 0, 1999).hp, 900);
  assert.equal(bossHpAt([[1000, 900], [2000, 600]], 1000, 0, 2000).hp, 600);
  assert.deepEqual(bossHpAt(undefined, 1000, 300, 2000), { hp: 700, max: 1000, estimated: true });
  assert.equal(bossHpAt(undefined, 1000, 300, 5000, 4000).hp, 0);
  assert.equal(bossHpAt(undefined, 0, 300, 2000).hp, null);
});

test("Play at the end starts over; big hits on the boss are the last three over the threshold", () => {
  assert.equal(playFrom(3951, 4000), 0);
  assert.equal(playFrom(3900, 4000), 3900);
  const replay = buildFightReplay({ durationMs: 2000, details: { skills: [
    { actorId: 1, name: "a", time: 6, dmg: 0, hitTimestamps: [0, 100, 200, 300, 400, 1500], hitDamages: [5000, 6000, 7000, 8000, 10, 9000] },
  ] } });
  const threshold = bigHitThreshold(replay.events);
  assert.equal(threshold, 9000);
  assert.equal(bigHitThreshold([]), 1000);
  assert.deepEqual(bigHitsAt(replay.events, 400, 5000).map((hit) => hit.damage), [6000, 7000, 8000]);
  assert.deepEqual(bigHitsAt(replay.events, 1400, 5000), []);
});

test("the boss scene at a time: facing held until the next turn, casts, markers and objects inside their spans, teams from their last change", () => {
  const scene: FightScene = {
    headings: [[1000, 90], [3000, -45]],
    casts: [[1000, 1, 1803140, 1500, 2]],
    marks: [[2000, 1803220, 0, 0, 4000]],
    objects: [[500, 1500, 2920752, 0, 0, 0], [900, -1, 2920792, 0, 0, 180]],
    teams: [[5000, 7, 1], [9000, 7, 2], [5000, 8, 2]],
  };
  assert.equal(headingAt(scene.headings, 999), undefined);
  assert.equal(headingAt(scene.headings, 2999), 90);
  assert.equal(headingAt(scene.headings, 1e9), -45);
  assert.equal(castsAt(scene.casts, 999).length, 0);
  assert.equal(castsAt(scene.casts, 2499).length, 1);
  assert.equal(castsAt(scene.casts, 2500).length, 0);
  assert.equal(marksAt(scene.marks, 5999).length, 1);
  assert.equal(marksAt(scene.marks, 6000).length, 0);
  assert.deepEqual(objectsAt(scene.objects, 1000).map((o) => o[2]), [2920752, 2920792]);
  assert.deepEqual(objectsAt(scene.objects, 1e9).map((o) => o[2]), [2920792], "-1 stays to the end");
  assert.equal(teamAt(scene.teams, 7, 4999), undefined);
  assert.equal(teamAt(scene.teams, 7, 5000), 1);
  assert.equal(teamAt(scene.teams, 7, 9000), 2);
  assert.equal(teamAt(scene.teams, 8, 9000), 2);
  assert.equal(castsAt(undefined, 0).length, 0, "Records without a scene");
});

test("the mechanics table finds a skill by its cast or marker code and by the objects it places, per boss", () => {
  assert.equal(mechSkill(2301038, 1803360)?.id, "orbs");
  assert.equal(mechObject(2301038, 2920765)?.id, "zikel");
  assert.equal(mechSkill(2301030, 1802880)?.shape, "cone");
  assert.equal(mechSkill(2301030, 1803360), undefined, "Another boss's code");
  assert.equal(mechSkill(undefined, 1803360), undefined);
  assert.equal(skillName(undefined, 2301038, 1803204), "Abyss, Expand (Orbs)", "A hit named after its cast of the same ten");
  assert.equal(skillName({ names: { 1803204: "Saved" } }, 2301038, 1803204), "Saved");
  assert.equal(skillName(undefined, 2301038, 1803155), undefined);
});

const P8 = "/mnt/c/Users/nazar/pm-scratch/auto_23701_1797114741379.json";
test("a saved Ludra fight: the orbs cast, then their objects, then the Colours teams", { skip: !existsSync(P8) && "sample fight not on this machine" }, () => {
  const record = JSON.parse(readFileSync(P8, "utf8")) as { mobCode: number; targetId: number; scene: FightScene };
  const boss = castsAt(record.scene.casts, 46000).filter(([, caster]) => caster === record.targetId);
  assert.deepEqual(boss.map(([, , code]) => mechSkill(record.mobCode, code)?.id), ["orbs"]);
  const objects = objectsAt(record.scene.objects, 50000).map(([, , code]) => mechObject(record.mobCode, code));
  assert.ok(objects.length > 0 && objects.every((row) => row?.id === "orbs" && row.shape === "circle"));
  assert.equal(headingAt(record.scene.headings, 40000), 57);
  assert.equal(teamAt(record.scene.teams, 5507, 380000), 1);
  assert.equal(teamAt(record.scene.teams, 5507, 470000), 2);
});

test("a danger area grows from its announce to its hit, then fades out in 600 ms", () => {
  assert.equal(zoneAlpha(1000, 3000, 999), 0);
  assert.equal(zoneAlpha(1000, 3000, 1000), 0.35);
  assert.equal(zoneAlpha(1000, 3000, 2000), 0.675);
  assert.equal(zoneAlpha(1000, 3000, 3000), 1);
  assert.equal(zoneAlpha(1000, 3000, 3300), 0.5);
  assert.equal(zoneAlpha(1000, 3000, 3600), 0);
  assert.equal(zoneAlpha(1000, 1000, 1000), 1, "A hit with no lead starts full");
});
