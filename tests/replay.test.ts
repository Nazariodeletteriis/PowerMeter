import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import {
  arenaBox, arenaFrame, boardArea, boardTiles, floorGrid, tileAt, arenaOf, bigHitsAt, bossMechsAt, mechSkills, objectAlpha, objectLook, phaseAt, ringsAt, sectorsAt, sweepAt, takenFloatsAt, bigHitThreshold, bossHpAt, bossTargetAt, buildArenaTracks, buildFightReplay, castsAt, damageAt, damagePrefix, deadAt, debuffAt, stageR,
  headingAt, laneAim, laneCastsAt, LANE_LOCK_MS, marksAt, mechObject, shortName, stripAt, wallAt, mechSkill, objectsAt, playFrom, replayCountAt, replayDps, replayFeed, skillName, spotAt, takenAt,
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
  assert.equal(skillName(undefined, 2301038, 1803155), "Expanding Ring", "The stomp's rings, named after its cast");
  assert.equal(skillName(undefined, 2301038, 1803505), undefined);
  // The stomp's ring: from its object, 11.7 m a second wider (fitted on 38 hits of Normal Ludra).
  const stomp = mechObject(2301038, 2920745)!;
  assert.deepEqual(ringsAt(stomp, [1000, 7600, 2920745, 0, 0, 0], 1700, 60000, 60).map((ring) => Math.round(ring.r * 10) / 10), [8.2]);
  assert.deepEqual(ringsAt(stomp, [1000, 7600, 2920745, 0, 0, 0], 900, 60000, 60), [], "Not before it lands");
});

test("a boss skill striking several areas at once draws each, until its hit and the fade", () => {
  // Ferocious Horn Nuakum (2320910, entity 28750): 1802110 is a disc and two rings, 850 ms after its cast.
  const casts: FightScene["casts"] = [[1000, 28750, 1802110, 850, 1], [1000, 99, 1802110, 850, 1]];
  const at = (ms: number) => bossMechsAt(casts, 28750, 2320910, ms).map(({ skill }) => `${skill.shape}${skill.r0 ?? 0}-${skill.r}`);
  assert.deepEqual(at(1500), ["cone0-5", "donut8-15", "donut15-25"]);
  assert.deepEqual(at(999), [], "Not before the cast");
  assert.deepEqual(at(1000 + 850 + 600), [], "Gone after the hit's fade");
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

test("Ludra's arena: a 60 m square on its middle, framed with 5 m around", () => {
  const arena = arenaOf(2301038)!;
  assert.deepEqual(arena, { x: 0, y: -20450, side: 60 });
  assert.deepEqual(arenaFrame(arena), { x: -3500, y: -23950, side: 7000 });
  assert.equal(arenaOf(2301030), undefined, "Bosses without one keep the fitted frame");
});

test("Ludra's orbs: the odd one red, the four spawned with it blue, the twins over them not drawn; zikel's anchor hidden", () => {
  const orbs = mechSkill(2301038, 1803200)!;
  const objects: NonNullable<FightScene["objects"]> = [
    [48200, 63300, 2920752, -576, -17681, 34], [48200, 63300, 2920754, 875, -19125, 96],
    [48400, 63400, 2920753, -576, -17681, 34], [48400, 63400, 2920755, 875, -19125, 96],
    [71400, 86500, 2920752, 0, -22450, 0],
  ];
  assert.deepEqual(objects.map((object) => objectLook(objects, object, orbs)), ["blue", "red", "hidden", "hidden", undefined],
    "Balls spawned without a red one keep the danger style");
  const zikel = mechSkill(2301038, 1803390)!;
  assert.equal(objectLook([], [0, 1, 2920765, 0, 0, 90], zikel), "hidden");
  assert.equal(objectLook([], [0, 1, 2921393, 0, 0, 0], mechSkill(2301038, 1803410)!), "spot");
});

test("zikel's lines one at a time: the line strikes 1.1 s after it comes, then the floor around it at 2.65 s, the line safe; gone before the next, 3.9 s later", () => {
  const zikel = mechSkill(2301038, 1803390)!;
  const lines = [293159, 297090, 301055];
  assert.deepEqual(stripAt(zikel, lines[0], lines[0]), { lane: 0.35, outside: 0 });
  assert.deepEqual(stripAt(zikel, lines[0], lines[0] + 1100), { lane: 1, outside: 0.35 }, "The line's hit");
  assert.deepEqual(stripAt(zikel, lines[0], lines[0] + 2650), { lane: 0, outside: 1 }, "The sides' hit");
  for (const [k, from] of lines.entries()) {
    const next = lines[k + 1];
    if (next !== undefined) assert.deepEqual(stripAt(zikel, from, next), { lane: 0, outside: 0 }, "Gone when the next arrives");
  }
  const vines = mechObject(2300812, 2920367)!;
  assert.equal(objectAlpha(vines, 0, 3600), 1, "Vakron's vines strike 3.6 s after they grow");
  assert.equal(objectAlpha(mechSkill(2301038, 1803200)!, 0, 99999), 1, "Rows without showMs stay as long as the object");
});

test("Urugugu: the round arena from its ring coming alive, 4.05 s after the cast, to the end of the next 1803230, faded in and out", () => {
  const round = mechSkills(2301038).find((skill) => skill.shape === "round")!;
  assert.equal(round.r, 25, "Takes in the two balls (20 m out, 3 m wide)");
  const casts: FightScene["casts"] = [[100000, 9, 1803240, 1500, 9], [132700, 9, 1803230, 1500, 9], [132700, 5, 1803240, 1500, 9]];
  assert.equal(phaseAt(casts, 9, round, 104049), undefined, "Not before the ring comes alive");
  assert.equal(phaseAt(casts, 9, round, 104250)?.alpha, 0.5);
  assert.deepEqual(phaseAt(casts, 9, round, 120000), { from: 104050, to: 134200, alpha: 1 });
  assert.equal(phaseAt(casts, 9, round, 134500)?.alpha, 0.5);
  assert.equal(phaseAt(casts, 9, round, 134800), undefined);
  assert.equal(phaseAt([[0, 9, 1803240, 1500, 9]], 9, round, 1e7)?.to, Infinity, "No closing cast: to the end");
});

test("the boss's mechanics on screen: from the cast to the last hit, wings to their second hit", () => {
  const casts: FightScene["casts"] = [[1000, 9, 1803370, 1670, 3], [1000, 4, 1803370, 1670, 3], [2000, 9, 1803110, 1500, 3]];
  assert.deepEqual(bossMechsAt(casts, 9, 2301038, 3500).map(({ skill }) => skill.id), ["wing", "diagonal"]);
  assert.deepEqual(bossMechsAt(casts, 9, 2301038, 5000).map(({ skill }) => skill.id), ["wing"], "Second wing lands at 3.85 s");
  assert.deepEqual(bossMechsAt(casts, 9, 2301038, 5450), []);
  const wing = mechSkill(2301038, 1803370)!;
  assert.deepEqual(sectorsAt(wing, 1000, 3100).map(({ a0, a1, alpha }) => [a0, a1, alpha]),
    [[-90, -45, 1], [-30, 45, 1], [-45, 30, 0.35], [45, 90, 0.35]],
    "First wing: the safe slice is on the boss's left (-45 to -30); the second shows from the first's hit");
  assert.deepEqual(sectorsAt(wing, 1000, 3000).map(({ a0 }) => a0), [-90, -30], "One wing at a time");
  assert.deepEqual(sectorsAt(wing, 1000, 4850).map(({ a0, a1 }) => [a0, a1]), [[-45, 30], [45, 90]], "Second wing: safe on its right (30 to 45)");
});

test("rings: two in a row from the object; the sweeping wave's one from each paw's own object, 11.5 m a second", () => {
  const wave = mechSkill(2301038, 1803310)!;
  const paw: NonNullable<FightScene["objects"]>[number] = [0, 6000, 2920760, -446, -23450, 90];
  assert.equal(mechObject(2301038, 2920760)?.id, "wave");
  assert.deepEqual(ringsAt(wave, paw, 0, 1e6, 60), []);
  assert.deepEqual(ringsAt(wave, paw, 2000, 1e6, 60), [{ x: -446, y: -23450, r: 23 }], "Where the paw struck");
  const rings = mechSkill(2301038, 1803280)!;
  assert.deepEqual(ringsAt(rings, [0, 8000, 2920819, 0, -24450, 90], 1000, 1e6, 60).map((ring) => ring.r), [7.5], "The second waits 1.8 s");
  assert.equal(ringsAt(mechSkill(2301038, 1803200)!, [0, -1, 2920752, 0, 0, 0], 500, 1000, 60)[0].r, 30, "One that stays reaches the side at the end");
});

test("a claw rakes its arc in 250 ms from its hit", () => {
  assert.equal(sweepAt(1000, 999), 0);
  assert.equal(sweepAt(1000, 1125), 0.5);
  assert.equal(sweepAt(1000, 2000), 1);
  const claw = mechSkill(2301038, 1803140)!;
  assert.deepEqual([claw.shape, claw.angle, claw.paw], ["claw", 85, 2]);
});

test("damage taken over the pawns: each player's newest two hits in the window", () => {
  const hits = takenHits({ taken: [[1000, 7, 500, 1803385], [1200, 7, 600, 1803385], [1300, 7, 700, 1803155], [1350, 8, 90, 1803155], [2600, 8, 1, 1]] });
  const floats = takenFloatsAt(hits, 1400, 1100);
  assert.deepEqual(floats.get(7)?.map((hit) => hit.damage), [600, 700]);
  assert.deepEqual(floats.get(8)?.map((hit) => hit.damage), [90]);
  assert.equal(takenFloatsAt(hits, 2500, 1100).size, 0, "Gone after the window");
  assert.equal(takenFloatsAt([], 1400, 1100).size, 0);
});

test("Bingo: the safe tile is where most of the living gather, blue from when they stay; the grid holds until they run onto the boss", () => {
  const arena = { x: 0, y: 0, side: 60 };
  assert.deepEqual(tileAt(arena, 6, -3000, -3000), [0, 0]);
  assert.deepEqual(tileAt(arena, 6, 900, -1500), [3, 1]);
  assert.equal(tileAt(arena, 6, 3000, 0), undefined, "Off the floor");
  // Three players walk onto tile [3, 1] by 15 s; a fourth stays apart and dies at 18 s; the boss waits at (2500, 2500).
  const players = buildArenaTracks([
    { actorId: 1, points: [[0, -2000, 2000], [10000, 900, -1500], [30000, 900, -1500], [32000, 2400, 2400]] },
    { actorId: 2, points: [[0, 2000, 2000], [12000, 800, -1600], [30000, 800, -1600], [32000, 2400, 2500]] },
    { actorId: 3, points: [[0, 0, 0], [15000, 500, -1200], [30000, 500, -1200], [33000, 2500, 2400]] },
    { actorId: 4, points: [[0, -2500, -2500], [30000, -2500, -2500]] },
  ], [{ actorId: 4, atMs: 18000 }]);
  const boss = buildArenaTracks([{ actorId: 9, points: [[0, 2500, 2500]] }])[0];
  const grid = floorGrid(players, boss, arena, 6, 0, 20800, 60000);
  assert.deepEqual(grid.safe, { tile: [3, 1], from: 14550 }, "Three of four living once the third steps in (steps of 250 ms back from the hit)");
  assert.equal(grid.until, 32550, "Most of the living within 10 m of the boss (the fourth is up again at 30 s: three of four)");
  assert.equal(floorGrid(players, boss, arena, 6, 0, 20800, 25000).until, 25000, "Else the boss's next cast");
  const scattered = buildArenaTracks([
    { actorId: 1, points: [[0, -2500, -2500]] }, { actorId: 2, points: [[0, 2500, 2500]] }, { actorId: 3, points: [[0, 0, 0]] },
  ]);
  assert.equal(floorGrid(scattered, undefined, arena, 6, 0, 20800, 25000).safe, undefined, "A wipe has no safe tile");
});

test("Bingo: Ludra's grid is 6 tiles of 6 m in the arena's middle; its tiles, the safe one, show where the lightning lands or at the hit", () => {
  const ludra = arenaOf(2301038)!;
  const bingo = mechSkills(2301038).find((skill) => skill.id === "bingo1")!;
  const board = boardArea(ludra, bingo);
  assert.equal(board.side, 36, "36 m, not the 60 m arena");
  assert.deepEqual(tileAt(board, 6, -1500, -19550), [0, 4], "Tile centres 6 m apart from (-15, +9) m");
  assert.equal(tileAt(board, 6, -2000, -20450), undefined, "20 m west of the middle is off the grid");
  // Bingo cast at 0, hit at 20800: tiles at 1800 (the safe one at [0, 4]); the lightning lands on it at 9000, elsewhere at 5000.
  const scene = {
    objects: [[1800, 21000, 2920771, -1500, -19550, 0], [1800, 21000, 2920772, 300, -20750, 0], [1800, 21000, 2920772, 300, -20750, 0],
      [1800, 21000, 2920772, 900, -21950, 0], [1800, 21000, 2920757, 0, -20450, 0], [40000, 60000, 2920772, -900, -19550, 0]],
    marks: [[2250, 1803012, 394, -20900, 2750], [6250, 1803012, -1449, -19486, 2750], [19000, 1803012, 900, -21950, 2750]],
  } as FightScene;
  assert.deepEqual(boardTiles(scene, bingo, board, 0, 20800), [
    { tile: [0, 4], safe: true, revealAt: 9000 },
    { tile: [3, 2], safe: false, revealAt: 5000 },
    { tile: [4, 0], safe: false, revealAt: 20800 },
  ], "One per tile, the next board's left out; a marker landing after the hit shows nothing");
  assert.deepEqual(boardTiles({}, bingo, board, 0, 20800), [], "Saved without its tiles");
  // A strike on a player shows the tile under them: player 5 on [4, 0] at 7000, player 6 on [3, 2] at 3000.
  const where = new Map([[5, { x: 900, y: -21950 }], [6, { x: 300, y: -20750 }]]);
  const struck = { ...scene, taken: [[7000, 5, 1200, 1803014], [3000, 6, 900, 1803012], [2000, 5, 500, 1803200], [21500, 6, 900, 1803014], [8000, 9, 900, 1803014]] } as FightScene;
  assert.deepEqual(boardTiles(struck, bingo, board, 0, 20800, (id) => where.get(id)).map(({ tile, revealAt }) => [tile, revealAt]),
    [[[0, 4], 9000], [[3, 2], 3000], [[4, 0], 7000]], "Earliest of marker and strike; other codes, strikes after the hit and players nowhere left out");
  assert.deepEqual(boardTiles(struck, bingo, board, 0, 20800).map(({ revealAt }) => revealAt), [9000, 5000, 20800], "Without where the players stand, markers only");
});

test("a name over a pawn keeps 10 characters, then an ellipsis", () => {
  assert.equal(shortName("Nazario"), "Nazario");
  assert.equal(shortName("Abcdefghij"), "Abcdefghij", "Exactly 10 stays whole");
  assert.equal(shortName("Abcdefghijk"), "Abcdefghij…");
  assert.equal(shortName("가나다라마바사아자차카"), "가나다라마바사아자차…");
});

test("Normal Rahu and Ludra are drawn with the Easy ones' rows", () => {
  assert.deepEqual(mechSkills(2301006), mechSkills(2301030));
  assert.deepEqual(mechSkills(2301014), mechSkills(2301038));
  assert.deepEqual(arenaOf(2301014), arenaOf(2301038));
  assert.equal(mechObject(2301006, 2920725)?.id, "rahuPuddle");
});

test("Rahu's bomb: its holder's time left, gone when it ends or passes on", () => {
  const debuffs: FightScene["debuffs"] = [[1000, 5, 1802710, 20000], [21000, 6, 1802715, 20000]];
  assert.deepEqual(debuffAt(debuffs, 5, 6000), { left: 15000, frac: 0.75 });
  assert.equal(debuffAt(debuffs, 5, 21000), undefined, "Passed on at its end");
  assert.deepEqual(debuffAt(debuffs, 6, 21000), { left: 20000, frac: 1 });
  assert.equal(debuffAt(debuffs, 7, 6000), undefined);
  assert.equal(debuffAt(undefined, 5, 6000), undefined);
});

test("a puddle grows in steps while it stays", () => {
  const stages: [number, number][] = [[0, 3], [20000, 5], [40000, 7]];
  assert.equal(stageR(stages, -1), undefined);
  assert.equal(stageR(stages, 0), 3);
  assert.equal(stageR(stages, 19999), 3);
  assert.equal(stageR(stages, 20000), 5);
  assert.equal(stageR(stages, 90000), 7);
});

test("Rahu's lanes: the Eye's from its helper at the edge, Time of Predation's from the boss; each locks 2 s before its hit", () => {
  const scene: FightScene = {
    objects: [[500, -1, 2920720, 0, 4250, 0]],
    casts: [[1000, 77, 1802890, 5000, 5], [1000, 99, 1802981, 3230, 6], [1000, 99, 1802730, 1500, 5]],
  };
  const lanes = laneCastsAt(scene, 2301006, 2000);
  assert.deepEqual(lanes.map(({ skill, target, origin }) => [skill.id, target, origin]), [["rahuEyeLane", 5, { x: 0, y: 4250 }], ["rahuPredation2", 6, undefined]]);
  assert.equal(laneCastsAt(scene, 2301006, 1000 + 6500 + 600).length, 0, "Gone after the hit's fade");
  // The target walks east 1 m a second: followed until the lock, then the lane stays.
  const at = (ms: number) => ({ x: ms / 10, y: 0 });
  const lock = 1000 + 6500 - LANE_LOCK_MS;
  assert.equal(laneAim({ x: 0, y: 0 }, at, 1000, 6500, 3000), 0);
  const aimed = laneAim({ x: 0, y: -1000 }, at, 1000, 6500, 7000)!;
  assert.equal(aimed, laneAim({ x: 0, y: -1000 }, at, 1000, 6500, lock));
  assert.ok(aimed !== laneAim({ x: 0, y: -1000 }, at, 1000, 6500, 3000));
  assert.equal(laneAim({ x: 0, y: 0 }, () => undefined, 1000, 6500, 3000), undefined);
});

test("Rahu's rows: the attacks with no announce are drawn from their execution, the chain's last parts behind it; the splash markers are small", () => {
  assert.deepEqual(mechSkills(2301006).filter((s) => s.codes.includes(1802770)).map((s) => s.impactMs), [1450, 1700]);
  const unannounced = mechSkills(2301006).filter((s) => s.start);
  assert.deepEqual(unannounced.map((s) => [s.codes[0], s.impactMs, s.rot]),
    [[1802780, 275, 180], [1802780, 500, 180], [1802790, 1050, 180], [1802790, 1265, 180], [1802790, 1480, 180], [1802690, 500, -30], [1802690, 850, 30]]);
  assert.equal(mechSkill(2301006, 1802880)?.yaw, 270, "The gaze's arc stays on 270, whatever the boss faces");
  assert.equal(mechSkill(2301006, 1802750)?.r, 2.5, "The ring cast's ground markers are its splashes");
  assert.equal(mechSkill(2301006, 1802720)?.r, 60, "Soul Strike covers the room");
  assert.equal(mechObject(2301006, 2920817)?.id, "rahuPuddle", "A predator left alive leaves the same puddle");
  assert.equal(objectLook([], [0, -1, 2920732, 0, 0, 0], mechObject(2301006, 2920732)!), "hidden", "The predator's ground signal; the add is 2920733");
  // A personal ring's wave: from 6 m at 16.36 m/s, gone past 54 m.
  const wave = mechObject(2301006, 2920717)!;
  assert.equal(ringsAt(wave, [1000, -1, 2920717, 0, 0, 0], 2000, 9e9, 60)[0].r, 6 + 16.36);
  assert.equal(ringsAt(wave, [1000, -1, 2920717, 0, 0, 0], 4000, 9e9, 60).length, 0);
  assert.equal(objectLook([], [0, -1, 2920722, 0, 0, 0], mechObject(2301006, 2920722)!), "hidden", "The stack follows its player, not its object");
});

test("Normal Ludra's side, rear and tail swipes and its fly-up blast have rows, placed from the hits seen", () => {
  const row = (code: number) => mechSkill(2301014, code);
  assert.deepEqual([row(1803070)?.rot, row(1803060)?.rot, row(1803080)?.rot], [-90, 125, 190]);
  assert.deepEqual([row(1803120)?.angle, row(1803120)?.r], [120, 35], "The fly-up blast is a frontal cone: no hit past 70° off its facing");
  assert.deepEqual([row(1803250)?.shape, row(1803130)?.shape], ["spread", "spread"], "The breath and the personal circles land where each player stood");
  assert.ok(row(1803050)?.start, "The aimed cleave has no announce");
  assert.deepEqual(mechSkills(2301014).filter((s) => s.shape === "disc").map((s) => [s.impactMs, s.at]), [[4596, [11.2, -21.5]], [5486, [12, 20]]]);
  assert.ok([1803060, 1803070, 1803080, 1803120].every((code) => row(code)?.uncertain), "Sizes from the hits seen: dashed");
});

test("Zikel's laser walls: each laser waits 1.58 s where it came, then runs its way at 24.1 m/s for 100 m", () => {
  const wall = mechObject(2301014, 2920676)!;
  assert.equal(wall.w, 2, "Each laser 2 m wide, 6 m between their axes: 4 m free between two");
  const piece: NonNullable<FightScene["objects"]>[number] = [1000, -1, 2920676, 0, 0, 90];
  assert.deepEqual(wallAt(wall, piece, 2000), { x: 0, y: 0, running: false });
  const ran = wallAt(wall, piece, 1000 + 1584 + 1000)!;
  assert.ok(ran.running && Math.abs(ran.x) < 1e-6 && Math.abs(ran.y - 2410) < 1e-6, "24.1 m down after a second");
  assert.equal(wallAt(wall, piece, 1000 + 1584 + 4200), undefined, "Gone past 100 m");
});
