import MECHANICS from "../../../data/bossMechanics.json" with { type: "json" };

type ReplaySkill = {
  actorId: number;
  name: string;
  time: number;
  dmg: number;
  hitTimestamps?: readonly number[];
  hitDamages?: readonly number[];
};

type ReplayDeath = {
  actorId: number;
  atMs: number;
  killer: string;
  skill: string;
  damage: number;
};

type ReplaySource = {
  durationMs: number;
  details: { skills: readonly ReplaySkill[] };
  deaths?: readonly ReplayDeath[];
};

type ReplayHit = {
  kind: "hit";
  atMs: number;
  actorId: number;
  skill: string;
  damage: number | null;
  estimated: boolean;
};

export type ReplayEvent = ReplayHit | (Omit<ReplayDeath, "damage"> & { kind: "death"; damage: number | null });

type ReplayPoint = {
  atMs: number;
  damage: number;
  measuredHits: number;
  hits: number;
  deaths: number;
};

const validTime = (atMs: number) => Number.isSafeInteger(atMs) && atMs >= 0;
const validDamage = (damage: number | undefined): damage is number => typeof damage === "number" && Number.isFinite(damage) && damage >= 0;

/** Number of chronologically sorted entries at or before the cursor, including ties. */
export function replayCountAt(entries: readonly { atMs: number }[], atMs: number) {
  let lo = 0;
  let hi = entries.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (entries[mid].atMs <= atMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function buildFightReplay(record: ReplaySource) {
  const events: ReplayEvent[] = [];
  let estimates = false;
  let incomplete = false;

  for (const skill of record.details.skills) {
    const times = skill.hitTimestamps ?? [];
    const amounts = skill.hitDamages;
    const count = Math.max(times.length, validTime(skill.time) ? skill.time : 0);
    const average = count > 0 && validDamage(skill.dmg) ? skill.dmg / count : null;
    if (count > times.length || (!times.length && skill.dmg > 0)) incomplete = true;

    for (const [index, atMs] of times.entries()) {
      if (!validTime(atMs)) {
        incomplete = true;
        continue;
      }

      // The exporter stores times and values at the same indexes. Older logs can have only times and a skill total.
      const recorded = amounts?.length === times.length ? amounts[index] : undefined;
      const damage = validDamage(recorded) ? recorded : average;
      const estimated = damage !== null && !validDamage(recorded);
      estimates ||= estimated;
      incomplete ||= damage === null;
      events.push({ kind: "hit", atMs, actorId: skill.actorId, skill: skill.name, damage, estimated });
    }
  }

  for (const death of record.deaths ?? []) {
    if (!validTime(death.atMs)) {
      incomplete = true;
      continue;
    }
    events.push({ ...death, kind: "death", damage: validDamage(death.damage) && death.damage > 0 ? death.damage : null });
  }

  events.sort((a, b) => a.atMs - b.atMs);

  const tracks = new Map<number, ReplayPoint[]>();
  for (const event of events) {
    const track = tracks.get(event.actorId) ?? [];
    const previous = track[track.length - 1];
    const damage = event.kind === "hit" ? event.damage : null;
    track.push({
      atMs: event.atMs,
      damage: (previous?.damage ?? 0) + (damage ?? 0),
      measuredHits: (previous?.measuredHits ?? 0) + Number(damage !== null),
      hits: (previous?.hits ?? 0) + Number(event.kind === "hit"),
      deaths: (previous?.deaths ?? 0) + Number(event.kind === "death"),
    });
    if (!previous) tracks.set(event.actorId, track);
  }

  // The record may report active combat time. The replay clock follows elapsed timestamps, including late deaths.
  const durationMs = Math.max(validTime(record.durationMs) ? record.durationMs : 0, events[events.length - 1]?.atMs ?? 0);
  return { events, tracks, durationMs, estimates, incomplete };
}

// ---------- positions ----------
/** Run speed (4.5 m/s). A gap between two places longer than this move takes is time stood still: hold, then move. */
const RUN_CM_PER_MS = 0.45;
/** The arena: 10 m around what it frames, its side from 40 to 160 m. */
const ARENA_PAD_CM = 1000;
const ARENA_MIN_CM = 4000;
const ARENA_MAX_CM = 16000;

type TrackSource = { actorId: number; points: readonly (readonly number[])[]; jumps?: readonly number[] };
export type Spot = { atMs: number; x: number; y: number; jump: boolean };
export type ArenaTrack = { actorId: number; spots: Spot[]; dead: { atMs: number; until: number }[] };

/**
 * Valid places of each actor and the spans it lay dead: from a death to its next place (risen, moving or casting).
 * Hits do not end a death: damage over time keeps landing after it.
 */
export function buildArenaTracks(track: readonly TrackSource[], deaths: readonly { actorId: number; atMs: number }[] = []): ArenaTrack[] {
  return track.flatMap(({ actorId, points, jumps }) => {
    const jumped = new Set(jumps);
    const spots = points.flatMap(([atMs, x, y], index) =>
      validTime(atMs) && Number.isFinite(x) && Number.isFinite(y) ? [{ atMs, x, y, jump: jumped.has(index) }] : []);
    if (!spots.length) return [];
    const dead = deaths.filter((death) => death.actorId === actorId && validTime(death.atMs))
      .sort((a, b) => a.atMs - b.atMs)
      .map(({ atMs }) => ({ atMs, until: spots[replayCountAt(spots, atMs)]?.atMs ?? Infinity }));
    return [{ actorId, spots, dead }];
  });
}

/** Place at `atMs`: straight line between places, a clean cut onto a teleport, the last place in gaps and after the end. */
export function spotAt(spots: readonly Spot[], atMs: number): { x: number; y: number } {
  const index = replayCountAt(spots, atMs) - 1;
  const from = spots[Math.max(0, index)];
  const to = spots[index + 1];
  if (index < 0 || !to || to.jump) return from;
  const start = Math.max(from.atMs, to.atMs - Math.hypot(to.x - from.x, to.y - from.y) / RUN_CM_PER_MS);
  if (atMs <= start) return from;
  const k = (atMs - start) / (to.atMs - start);
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}

export const deadAt = (dead: ArenaTrack["dead"], atMs: number) => atMs < (dead[replayCountAt(dead, atMs) - 1]?.until ?? -1);

const percentile = (sorted: readonly number[], p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];

/**
 * The square the arena shows, fixed for the whole fight. With the boss's track: centred on the span the boss covers,
 * wide enough for that span and for 97% of the players' places around it (sampled every max(0.5 s, fight / 400)).
 * Without: the middle 80% of everyone's places. 10 m around, 40 to 160 m a side.
 */
export function arenaBox(tracks: readonly ArenaTrack[], bossId?: number, durationMs = 0) {
  const boss = tracks.find((track) => track.actorId === bossId);
  const fit = (cx: number, cy: number, half: number) => {
    const side = Math.min(ARENA_MAX_CM, Math.max(ARENA_MIN_CM, 2 * (half + ARENA_PAD_CM)));
    return { x: cx - side / 2, y: cy - side / 2, side };
  };
  if (boss) {
    const step = Math.max(500, durationMs / 400);
    const times: number[] = [];
    for (let at = 0; at <= durationMs; at += step) times.push(at);
    const route = times.map((at) => spotAt(boss.spots, at));
    const xs = route.map((p) => p.x);
    const ys = route.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const reach = tracks.filter((track) => track !== boss)
      .flatMap((track) => times.map((at) => spotAt(track.spots, at)))
      .map((p) => Math.max(Math.abs(p.x - cx), Math.abs(p.y - cy)))
      .sort((a, b) => a - b);
    return fit(cx, cy, Math.max((x1 - x0) / 2, (y1 - y0) / 2, reach.length ? percentile(reach, 0.97) : 0));
  }
  const xs = tracks.flatMap((track) => track.spots.map((spot) => spot.x)).sort((a, b) => a - b);
  const ys = tracks.flatMap((track) => track.spots.map((spot) => spot.y)).sort((a, b) => a - b);
  if (!xs.length) return undefined;
  const [x0, x1, y0, y1] = [percentile(xs, 0.1), percentile(xs, 0.9), percentile(ys, 0.1), percentile(ys, 0.9)];
  return fit((x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0) / 2);
}

/** The last 2.5 s of an actor's way, in 13 places, oldest first (the tail drawn behind a pawn). */
export function trailAt(spots: readonly Spot[], atMs: number, tailMs = 2500, count = 13) {
  return Array.from({ length: count }, (_, k) => spotAt(spots, Math.max(0, atMs - tailMs + (tailMs * k) / (count - 1))));
}

// ---------- boss scene ----------
/** What a saved boss fight shows on the ground (FightRecord.scene): times in ms from the start, places in cm. */
export type FightScene = {
  /** [ms, degrees]: the boss faces (cos h, sin h) in world and arena coordinates from ms until the next one. */
  headings?: [number, number][];
  /** [ms, caster id, skill code, cast ms, target id]. */
  casts?: [number, number, number, number, number][];
  /** [ms, skill code, x, y, ms to the hit]. */
  marks?: [number, number, number, number, number][];
  /** [arrival ms, leaving ms (-1: stays to the end), object code, x, y, degrees]. */
  objects?: [number, number, number, number, number, number][];
  /** [ms, player id, 1 red | 2 blue]: changes only. */
  teams?: [number, number, number][];
  /** [ms, current HP] the game sent for the boss, on change. Missing before 0.99.3. */
  bossHp?: [number, number][];
  /** [ms, player id, damage, skill code]: hits the players took from mobs. Missing before 0.99.3. */
  taken?: [number, number, number, number][];
  /** [ms, player id, skill code, duration ms]: effects a mechanic keeps on the players (Rahu's bomb). Missing before 0.99.11. */
  debuffs?: [number, number, number, number][];
  /** Skill code → name, for the codes in `casts` and `taken`. */
  names?: Record<string, string>;
};
/** A row of src/data/bossMechanics.json: `impactMs` from the announced cast to the hit, sizes in metres. */
export type MechSkill = {
  id: string; name: string; codes: number[]; impactMs: number; lead: number; lethal: boolean;
  shape: string; r?: number; w?: number; angle?: number; objects?: number[];
  /** Objects kept with the fight but not drawn (a twin spawned over another, a sequence's anchor). */
  hidden?: number[];
  /** The odd orb: drawn red, the orbs spawned with it blue. */
  red?: number[];
  /** Each object shows this long from its arrival, then fades (lines that come one at a time). */
  showMs?: number;
  /** Rings an object sends out, `gapMs` apart; from the boss's right paw then its left, `paw` m off its middle. */
  rings?: number; gapMs?: number; paw?: number;
  /** A ring that starts `r0` m wide and grows `speed` m a second (without them it reaches the far side as its object leaves).
   *  On a sector or a line: where it starts, `r` where it ends (a line without `r` crosses the arena). */
  r0?: number; speed?: number;
  /** [from, to, hit ms]: areas around the facing (degrees, + to the boss's right) that land one after the other. */
  sectors?: [number, number, number][];
  /** Tiles a side of the floor grid, and each tile's side (m; the arena's side split in `tiles` without it). */
  tiles?: number; m?: number;
  /** The grid's tile objects, the safe one among them, and the ground markers whose landing shows a tile. */
  cells?: number[]; safe?: number[]; reveal?: number[];
  /** A line that strikes `hitMs` after it comes, then the floor around it `outsideMs` after it came (the line is safe).
   *  Any other object strikes `hitMs` after it comes (0: as it comes) and, still there after the flash, is a lasting area. */
  hitMs?: number; outsideMs?: number;
  /** Its size is an estimate from the hits seen: drawn dashed. */
  uncertain?: boolean;
  /** Rays around the boss. */
  n?: number;
  /** How its objects are drawn when not by danger ("spot": a place to stand). */
  look?: string;
  /** The cast that closes the phase this skill opens. */
  until?: number;
  /** Degrees off the boss's facing (+ to its right): a cross turned 45°, an area behind it at 180. */
  rot?: number;
  /** A fixed direction in the arena (degrees, as the facing), whatever the boss faces (Rahu's gaze, always at 270). */
  yaw?: number;
  /** Its skill has no announce: the boss's execution stands for the cast (`impactMs` from it). */
  start?: boolean;
  /** A disc's centre off the boss: [metres, degrees off its facing, + to its right]. */
  at?: [number, number];
  /** [ms from its arrival, radius m]: an object that grows in steps (the bomb's puddle). */
  stages?: [number, number][];
};
/** Where a boss fights: the middle in world units (cm), the side in metres. */
export type Arena = { x: number; y: number; side: number };
type BossTable = { skills: MechSkill[]; draw?: MechSkill[]; arena?: Arena };

// A Normal boss of Ludra's Sanctuary casts the Easy one's skills: it is drawn with its rows.
const ALIAS = (MECHANICS as { alias?: Record<string, number> }).alias ?? {};
const bossTable = (mobCode?: number) => (MECHANICS.bosses as Record<string, BossTable>)[String(ALIAS[String(mobCode)] ?? mobCode)];
// `draw` rows are drawn in the replay only: the alerts read `skills`.
export const mechSkills = (mobCode?: number): MechSkill[] => [...(bossTable(mobCode)?.skills ?? []), ...(bossTable(mobCode)?.draw ?? [])];
export const arenaOf = (mobCode?: number) => bossTable(mobCode)?.arena;
/** The view of a boss's arena: the square and `padM` around it, in world units, as `arenaBox` gives it. */
export function arenaFrame({ x, y, side }: Arena, padM = 5) {
  const cm = (side + 2 * padM) * 100;
  return { x: x - cm / 2, y: y - cm / 2, side: cm };
}
/** The boss's table row for a skill code (cast or ground marker). */
export const mechSkill = (mobCode: number | undefined, code: number) => mechSkills(mobCode).find((s) => s.codes.includes(code));
/** The boss's table row whose skill places this object. */
export const mechObject = (mobCode: number | undefined, code: number) => mechSkills(mobCode).find((s) => s.objects?.includes(code));

// Scene lists hold a few hundred rows at most: a scan per frame is cheaper than keeping indexes.
/** Where the boss faces at `atMs` (degrees), undefined before the first heading. */
export function headingAt(headings: FightScene["headings"] = [], atMs: number) {
  let heading: number | undefined;
  for (const [ms, deg] of headings) if (ms <= atMs) heading = deg;
  return heading;
}
/** Casts under way at `atMs`. */
export const castsAt = (casts: FightScene["casts"] = [], atMs: number) => casts.filter(([ms, , , castMs]) => ms <= atMs && atMs < ms + castMs);
/** Ground markers waiting for their hit at `atMs`. */
export const marksAt = (marks: FightScene["marks"] = [], atMs: number) => marks.filter(([ms, , , , hitMs]) => ms <= atMs && atMs < ms + hitMs);
/** Objects on the ground at `atMs`. */
export const objectsAt = (objects: FightScene["objects"] = [], atMs: number) =>
  objects.filter(([from, until]) => from <= atMs && (until === -1 || atMs < until));
/** A player's Colours team at `atMs` (1 red, 2 blue), undefined until it gets one. */
export function teamAt(teams: FightScene["teams"] = [], playerId: number, atMs: number) {
  let team: number | undefined;
  for (const [ms, id, colour] of teams) if (id === playerId && ms <= atMs) team = colour;
  return team;
}

/** The bomb on a player at `atMs`: ms left and the share of its time left, undefined when they carry none. */
export function debuffAt(debuffs: FightScene["debuffs"] = [], playerId: number, atMs: number) {
  let on: { left: number; frac: number } | undefined;
  for (const [ms, id, , dur] of debuffs) if (id === playerId && ms <= atMs && atMs < ms + dur) on = { left: ms + dur - atMs, frac: (ms + dur - atMs) / dur };
  return on;
}

/** An object's radius (m) `ageMs` after it came, by its row's `stages`; undefined before the first. */
export function stageR(stages: readonly [number, number][], ageMs: number) {
  let r: number | undefined;
  for (const [ms, m] of stages) if (ageMs >= ms) r = m;
  return r;
}

/**
 * Opacity of a danger area announced at `fromMs` that hits at `hitMs`: from 0.35 at the announce to 1 at the hit, then
 * down to 0 over `fadeMs`; 0 outside. A function of the cursor, so a seek and playback draw the same frame.
 */
export function zoneAlpha(fromMs: number, hitMs: number, atMs: number, fadeMs = 600) {
  if (atMs < fromMs || atMs >= hitMs + fadeMs) return 0;
  if (atMs < hitMs) return 0.35 + (0.65 * (atMs - fromMs)) / Math.max(1, hitMs - fromMs);
  return 1 - (atMs - hitMs) / fadeMs;
}

/** When a skill's last hit lands, from its cast. */
const lastHitMs = (skill: MechSkill) => Math.max(skill.impactMs, ...(skill.sectors ?? []).map(([, , hit]) => hit));

/**
 * The boss's casts of table skills on screen at `atMs`: from the cast to its last hit and the fade after it. A skill
 * that strikes several areas at once has a row each (a disc and two rings).
 */
export function bossMechsAt(casts: FightScene["casts"] = [], bossId: number | undefined, mobCode: number | undefined, atMs: number, fadeMs = 600) {
  return casts.flatMap(([ms, caster, code, castMs, target]) =>
    caster === bossId && ms <= atMs
      ? mechSkills(mobCode).filter((skill) => skill.codes.includes(code) && atMs < ms + lastHitMs(skill) + fadeMs).map((skill) => ({ ms, skill, target, castMs }))
      : [],
  );
}

/** A lane stops following its target this long before its hit (Rahu's Eye and Time of Predation lock first). */
export const LANE_LOCK_MS = 2000;

/**
 * Casts of `lane` rows on screen at `atMs`, by the boss or by a helper (the Eye's lane comes from an object at the
 * arena's edge): each from its cast to its hit and the fade after it, with its origin, the row's newest object up to
 * the cast (undefined: the boss) and its target.
 */
export function laneCastsAt(scene: FightScene | undefined, mobCode: number | undefined, atMs: number, fadeMs = 600) {
  return (scene?.casts ?? []).flatMap(([ms, , code, , target]) => {
    const skill = mechSkills(mobCode).find((s) => s.shape === "lane" && s.codes.includes(code));
    if (!skill || atMs < ms || atMs >= ms + skill.impactMs + fadeMs) return [];
    const from = (scene?.objects ?? []).filter(([at, , oc]) => at <= ms && skill.objects?.includes(oc)).pop();
    return [{ ms, skill, target, origin: from && { x: from[3], y: from[4] } }];
  });
}

/** Where a lane cast at `castMs` points at `atMs` (degrees, world): towards its target, followed until LANE_LOCK_MS before the hit. */
export function laneAim(origin: { x: number; y: number }, targetAt: (ms: number) => { x: number; y: number } | undefined, castMs: number, impactMs: number, atMs: number) {
  const to = targetAt(Math.min(atMs, castMs + impactMs - LANE_LOCK_MS));
  return to && (Math.atan2(to.y - origin.y, to.x - origin.x) * 180) / Math.PI;
}

/**
 * The phase a boss cast of `skill` opens, at `atMs`: from `impactMs` after the last such cast (Urugugu's ring comes
 * alive 4 s in) to the end of the next `until` cast after it (the fight's end without one), with its opacity (in over
 * 400 ms, out over 600 ms). Undefined outside.
 */
export function phaseAt(casts: FightScene["casts"] = [], bossId: number | undefined, skill: MechSkill, atMs: number) {
  const from = casts.filter(([ms, caster, code]) => caster === bossId && ms + skill.impactMs <= atMs && skill.codes.includes(code)).pop()?.[0];
  if (from === undefined) return undefined;
  const close = casts.find(([ms, caster, code]) => caster === bossId && ms > from && code === skill.until);
  const to = close ? close[0] + close[3] : Infinity;
  const alpha = Math.min(1, (atMs - from - skill.impactMs) / 400, (to + 600 - atMs) / 600);
  return alpha > 0 ? { from: from + skill.impactMs, to, alpha } : undefined;
}

type SceneObject = NonNullable<FightScene["objects"]>[number];

/**
 * How a mechanic object is drawn: not at all (`hidden`), red (the odd orb), blue (an orb spawned within 0.5 s of a red
 * one), else its row's `look` (undefined: by danger).
 */
export function objectLook(objects: readonly SceneObject[], [from, , code]: SceneObject, skill: MechSkill) {
  if (skill.hidden?.includes(code)) return "hidden";
  if (skill.red?.includes(code)) return "red";
  if (skill.red && objects.some(([at, , other]) => skill.red!.includes(other) && Math.abs(at - from) <= 500)) return "blue";
  return skill.look;
}

/** An object's opacity: a row with `showMs` shows each object that long from its arrival, then fades (zikel's lines). */
export const objectAlpha = (skill: MechSkill, from: number, atMs: number) => (skill.showMs ? zoneAlpha(from, from + skill.showMs - 600, atMs) : 1);

/**
 * A line with `hitMs` and `outsideMs` at `atMs` (arrived at `from`): the line's own danger, from its arrival to its hit,
 * and the floor around it, from the line's hit to its own (the line is then the safe place); each fades over 600 ms.
 */
export const stripAt = (skill: MechSkill, from: number, atMs: number) => ({
  lane: zoneAlpha(from, from + (skill.hitMs ?? 0), atMs),
  outside: zoneAlpha(from + (skill.hitMs ?? 0), from + (skill.outsideMs ?? 0), atMs),
});

/**
 * The rings an object sends out at `atMs`: the row's `rings` (one by default), each `gapMs` after the one before, from
 * the boss's right paw then its left when the row has `paw`. Each grows from nothing to `sideM` (m) as the object
 * leaves (the fight's end, `endMs`, for one that stays). Places in world units, radii in metres.
 */
export function ringsAt(skill: MechSkill, [from, until, , x, y, deg]: SceneObject, atMs: number, endMs: number, sideM: number) {
  const span = Math.max(1, (until === -1 ? endMs : until) - from);
  const side = ((deg + 90) * Math.PI) / 180;
  return Array.from({ length: skill.rings ?? 1 }, (_, k) => {
    const off = (skill.paw ?? 0) * 100 * (k % 2 ? -1 : 1);
    const t = atMs - from - k * (skill.gapMs ?? 0);
    const r = skill.speed ? (skill.r0 ?? 0) + (skill.speed * t) / 1000 : (sideM * t) / span;
    return { x: x + off * Math.cos(side), y: y + off * Math.sin(side), r: t > 0 ? r : 0 };
    // A wave with a speed stops at the row's `r` (Rahu's personal rings run out at 54 m).
  }).filter((ring) => ring.r > 0 && !(skill.speed && skill.r && ring.r > skill.r));
}

/**
 * A piece of a moving wall at `atMs` (Zikel's lasers): it waits `hitMs` where it came, then runs along its heading at
 * `speed` m a second for `r` m and is gone. Its place in world units, and whether it runs; undefined once gone.
 */
export function wallAt(skill: MechSkill, [from, , , x, y, deg]: SceneObject, atMs: number) {
  const runMs = atMs - from - (skill.hitMs ?? 0);
  const m = Math.max(0, ((skill.speed ?? 0) * runMs) / 1000);
  if (m > (skill.r ?? Infinity)) return undefined;
  const a = (deg * Math.PI) / 180;
  return { x: x + m * 100 * Math.cos(a), y: y + m * 100 * Math.sin(a), running: runMs >= 0 };
}

/**
 * The areas of a skill with `sectors` at `atMs` (cast at `castMs`), one hit at a time: each shows from the hit before
 * its own (the cast for the first), grows to its hit, then fades.
 */
export function sectorsAt(skill: MechSkill, castMs: number, atMs: number) {
  const hits = [...new Set((skill.sectors ?? []).map(([, , hit]) => hit))].sort((a, b) => a - b);
  return (skill.sectors ?? []).map(([a0, a1, hit]) => ({ a0, a1, hit: castMs + hit, alpha: zoneAlpha(castMs + (hits[hits.indexOf(hit) - 1] ?? 0), castMs + hit, atMs) }))
    .filter((s) => s.alpha > 0);
}

/** How much of a sweep landing at `hitMs` is done at `atMs`: 0 before, 1 after `sweepMs`. */
export const sweepAt = (hitMs: number, atMs: number, sweepMs = 250) => Math.min(1, Math.max(0, (atMs - hitMs) / sweepMs));

/** A floor grid's square: the arena's middle, `tiles` tiles of `m` metres a side (the whole arena without `m`). */
export const boardArea = (arena: Arena, skill: MechSkill): Arena => ({ ...arena, side: skill.m && skill.tiles ? skill.m * skill.tiles : arena.side });

/** The tile [column, row] of the arena's `tiles` × `tiles` floor grid under a place, from its west and north edges. */
export function tileAt({ x, y, side }: Arena, tiles: number, px: number, py: number): [number, number] | undefined {
  const size = (side * 100) / tiles;
  const [c, r] = [Math.floor((px - x) / size + tiles / 2), Math.floor((py - y) / size + tiles / 2)];
  return c >= 0 && c < tiles && r >= 0 && r < tiles ? [c, r] : undefined;
}

/**
 * A floor grid cast at `castMs` landing at `impactMs`. Its safe tile is the one holding most of the living players at
 * the hit, shown from when they gathered there (most of them in it ever since, checked every 250 ms); none when no tile
 * holds most of them (a wipe). The grid stays until the next phase: most of the living within 10 m of the boss (they run
 * onto it in the stagger), or the boss's next cast, or the fight's end.
 */
export function floorGrid(players: readonly ArenaTrack[], boss: ArenaTrack | undefined, arena: Arena, tiles: number,
  castMs: number, impactMs: number, nextCastMs: number) {
  const STEP = 250;
  const living = (at: number) => players.filter((track) => !deadAt(track.dead, at)).map((track) => spotAt(track.spots, at));
  const most = (at: number, held: (p: { x: number; y: number }) => boolean) => {
    const here = living(at);
    return here.length > 0 && 2 * here.filter(held).length > here.length;
  };
  const end = impactMs - STEP;
  const counts = new Map<string, number>();
  for (const p of living(end)) {
    const tile = tileAt(arena, tiles, p.x, p.y);
    if (tile) counts.set(String(tile), (counts.get(String(tile)) ?? 0) + 1);
  }
  const [key] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  const inSafe = (p: { x: number; y: number }) => String(tileAt(arena, tiles, p.x, p.y)) === key;
  let safe: { tile: [number, number]; from: number } | undefined;
  if (key && most(end, inSafe)) {
    let from = end;
    while (from - STEP >= castMs && most(from - STEP, inSafe)) from -= STEP;
    safe = { tile: key.split(",").map(Number) as [number, number], from };
  }
  let until = nextCastMs;
  for (let at = impactMs; boss && at < nextCastMs; at += STEP) {
    const b = spotAt(boss.spots, at);
    if (most(at, (p) => Math.hypot(p.x - b.x, p.y - b.y) <= 1000)) {
      until = at;
      break;
    }
  }
  return { safe, until: Math.max(impactMs, until) };
}

/**
 * A floor grid's tiles from its tile objects arrived between `castMs` and `impactMs`: each with whether it is the safe
 * one and when it shows: at the first `reveal` marker landing on it, or a `reveal` hit on a player standing on it
 * (`spotOf` gives where), or at the hit. Each strike lands on one tile only. Empty for a fight saved without them.
 */
export function boardTiles(scene: FightScene | undefined, skill: MechSkill, board: Arena, castMs: number, impactMs: number,
  spotOf?: (actorId: number, atMs: number) => { x: number; y: number } | undefined) {
  const tiles = skill.tiles ?? 0;
  const landed = [
    ...(scene?.marks ?? []).filter(([ms, code, , , hitMs]) => skill.reveal?.includes(code) && ms >= castMs && ms + hitMs <= impactMs)
      .map(([ms, , x, y, hitMs]) => ({ at: ms + hitMs, tile: String(tileAt(board, tiles, x, y)) })),
    ...(scene?.taken ?? []).flatMap(([ms, player, , code]) => {
      const spot = skill.reveal?.includes(code) && ms >= castMs && ms <= impactMs ? spotOf?.(player, ms) : undefined;
      return spot ? [{ at: ms, tile: String(tileAt(board, tiles, spot.x, spot.y)) }] : [];
    }),
  ];
  const seen = new Set<string>();
  return (scene?.objects ?? []).flatMap(([from, , code, x, y]) => {
    const tile = skill.cells?.includes(code) && from >= castMs && from <= impactMs ? tileAt(board, tiles, x, y) : undefined;
    if (!tile || seen.has(String(tile))) return [];
    seen.add(String(tile));
    const revealAt = Math.min(impactMs, ...landed.filter((mark) => mark.tile === String(tile)).map((mark) => mark.at));
    return [{ tile, safe: !!skill.safe?.includes(code), revealAt }];
  });
}

/**
 * A skill's name: the one saved with the fight, else the mechanics table's, else the table's for the cast of the same
 * ten (a mechanic's hits carry its cast code plus a unit: 1803204 is a hit of the orbs, cast 1803200).
 */
export const skillName = (scene: FightScene | undefined, mobCode: number | undefined, code: number) =>
  scene?.names?.[code] || mechSkill(mobCode, code)?.name || mechSkill(mobCode, code - (code % 10))?.name;

/** A name over a pawn: its first `max` characters and "…" past them. */
export const shortName = (name: string, max = 10) => ([...name].length > max ? [...name].slice(0, max).join("") + "…" : name);

/** Who the boss aims at, at `atMs`: the player its last cast aimed at, none after `endMs` (the kill). */
export function bossTargetAt(casts: FightScene["casts"] = [], bossId: number | undefined, players: ReadonlySet<number>, atMs: number, endMs = Infinity) {
  if (atMs >= endMs) return undefined;
  let target: number | undefined;
  for (const [ms, caster, , , aim] of casts) if (ms <= atMs && caster === bossId && players.has(aim)) target = aim;
  return target;
}

// ---------- clock ----------
export const SPEEDS = [0.25, 0.5, 0.75, 1, 2, 4];
/** Smallest move of the cursor; Play this close to the end starts over. */
export const STEP_MS = 50;
export const playFrom = (atMs: number, durationMs: number) => (atMs >= durationMs - STEP_MS ? 0 : atMs);

// ---------- damage over time ----------
export const BUCKET_MS = 500;

/**
 * Each actor's DPS curve: damage in 0.5 s buckets (hits before 0 and after the end left out, one at the end in the last),
 * each point the mean of its bucket and up to three before it.
 */
export function replayDps(events: readonly ReplayEvent[], durationMs: number) {
  const count = Math.max(1, Math.ceil(durationMs / BUCKET_MS));
  const buckets = new Map<number, number[]>();
  for (const event of events) {
    if (event.kind !== "hit" || event.damage === null || event.atMs > durationMs) continue;
    const row = buckets.get(event.actorId) ?? Array<number>(count).fill(0);
    row[Math.min(count - 1, Math.floor(event.atMs / BUCKET_MS))] += event.damage;
    buckets.set(event.actorId, row);
  }
  const byActor = new Map([...buckets].map(([id, row]) => [id, smoothDps(row)]));
  return { count, buckets, byActor };
}

export function smoothDps(buckets: readonly number[]) {
  return buckets.map((_, i) => {
    const from = Math.max(0, i - 3);
    let sum = 0;
    for (let k = from; k <= i; k++) sum += buckets[k];
    return (sum * 1000) / (BUCKET_MS * (i - from + 1));
  });
}

/** Running total of measured damage after each event (same order as `events`). */
export function damagePrefix(events: readonly ReplayEvent[]) {
  let total = 0;
  return events.map((event) => (total += event.kind === "hit" ? event.damage ?? 0 : 0));
}

/** Damage up to and including `atMs` from a prefix of `damagePrefix`. */
export const damageAt = (events: readonly { atMs: number }[], prefix: readonly number[], atMs: number) => prefix[replayCountAt(events, atMs) - 1] ?? 0;

/**
 * The boss's HP at `atMs`. Read from the game when the fight has readings (null before the first: not known yet),
 * else its max HP less the party's damage, marked estimated. Zero from the kill on.
 */
export function bossHpAt(readings: FightScene["bossHp"], maxHp: number, dealt: number, atMs: number, killedAt?: number) {
  const max = Math.max(maxHp, ...(readings ?? []).map(([, hp]) => hp));
  if (!max) return { hp: null, max: 0, estimated: false };
  if (killedAt !== undefined && atMs >= killedAt) return { hp: 0, max, estimated: false };
  if (readings?.length) {
    let reading: [number, number] | undefined;
    for (const r of readings) if (r[0] <= atMs) reading = r;
    return { hp: reading ? reading[1] : null, max, estimated: false };
  }
  return { hp: Math.max(0, max - dealt), max, estimated: true };
}

/** The big hits on the boss to float over it: the last three in 0.9 s of at least max(1 000, 95th percentile of all hits). */
export function bigHitThreshold(events: readonly ReplayEvent[]) {
  const amounts = events.flatMap((event) => (event.kind === "hit" && event.damage !== null ? [event.damage] : [])).sort((a, b) => a - b);
  return Math.max(1000, amounts.length ? percentile(amounts, 0.95) : 0);
}
export function bigHitsAt(events: readonly ReplayEvent[], atMs: number, threshold: number, windowMs = 900) {
  return events.slice(replayCountAt(events, atMs - windowMs), replayCountAt(events, atMs))
    .filter((event): event is ReplayHit => event.kind === "hit" && event.damage !== null && event.damage >= threshold)
    .slice(-3);
}

// ---------- damage taken ----------
export type TakenHit = { atMs: number; actorId: number; damage: number; code: number };

export const takenHits = (scene?: FightScene): TakenHit[] =>
  (scene?.taken ?? []).filter(([ms, , damage]) => validTime(ms) && validDamage(damage))
    .map(([atMs, actorId, damage, code]) => ({ atMs, actorId, damage, code }))
    .sort((a, b) => a.atMs - b.atMs);

/** Each player's damage taken up to and including `atMs`. */
export function takenAt(hits: readonly TakenHit[], atMs: number) {
  const totals = new Map<number, number>();
  for (const hit of hits.slice(0, replayCountAt(hits, atMs))) totals.set(hit.actorId, (totals.get(hit.actorId) ?? 0) + hit.damage);
  return totals;
}

/** The hits each player took in the `windowMs` before `atMs`, the newest two (floated over the pawn). */
export function takenFloatsAt(hits: readonly TakenHit[], atMs: number, windowMs: number) {
  const recent = new Map<number, TakenHit[]>();
  for (const hit of hits.slice(replayCountAt(hits, atMs - windowMs), replayCountAt(hits, atMs))) recent.set(hit.actorId, [...(recent.get(hit.actorId) ?? []), hit].slice(-2));
  return recent;
}

/**
 * Damage taken per player and skill: the seven skills that dealt the most as columns, the rest in "others" (null name).
 * `fatal` the skills that landed a killing blow on that player.
 */
export function takenMatrix(hits: readonly TakenHit[], name: (code: number) => string, deaths: readonly { actorId: number; skillCode?: number }[] = []) {
  const bySkill = new Map<string, number>();
  for (const hit of hits) bySkill.set(name(hit.code), (bySkill.get(name(hit.code)) ?? 0) + hit.damage);
  const ranked = [...bySkill].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([skill]) => skill);
  const columns: (string | null)[] = ranked.slice(0, 7);
  if (ranked.length > 7) columns.push(null);
  const rows = new Map<number, { cells: number[]; counts: number[]; total: number; fatal: Set<number> }>();
  for (const hit of hits) {
    const row = rows.get(hit.actorId) ?? { cells: columns.map(() => 0), counts: columns.map(() => 0), total: 0, fatal: new Set<number>() };
    const at = columns.indexOf(name(hit.code));
    const column = at === -1 ? columns.length - 1 : at;
    row.cells[column] += hit.damage;
    row.counts[column] += 1;
    row.total += hit.damage;
    rows.set(hit.actorId, row);
  }
  for (const death of deaths) {
    const row = rows.get(death.actorId);
    const column = death.skillCode === undefined ? -1 : columns.indexOf(name(death.skillCode));
    if (row && column !== -1) row.fatal.add(column);
  }
  return { columns, rows: [...rows].sort((a, b) => b[1].total - a[1].total || a[0] - b[0]) };
}

// ---------- events feed ----------
export type FeedItem =
  | { kind: "cast"; atMs: number; actorId: number; code: number; name: string; castMs: number }
  | { kind: "death"; atMs: number; actorId: number; skill: string }
  | { kind: "return"; atMs: number; actorId: number }
  | { kind: "kill"; atMs: number };

/**
 * What happened in the fight, in time order: the boss's named casts (one per announce, a repeat in 3 s is the same),
 * the players' deaths and returns, the kill.
 */
export function replayFeed(
  record: { scene?: FightScene; mobCode?: number; targetId?: number; deaths?: readonly { actorId: number; atMs: number; skill: string }[] },
  tracks: readonly ArenaTrack[],
  killedAt?: number,
): FeedItem[] {
  const items: FeedItem[] = [];
  const last = new Map<number, number>();
  for (const [atMs, caster, code, castMs] of record.scene?.casts ?? []) {
    const name = caster === record.targetId ? skillName(record.scene, record.mobCode, code) : undefined;
    if (!name || atMs - (last.get(code) ?? -Infinity) < 3000) continue;
    last.set(code, atMs);
    items.push({ kind: "cast", atMs, actorId: caster, code, name, castMs });
  }
  for (const { actorId, atMs, skill } of record.deaths ?? []) if (validTime(atMs)) items.push({ kind: "death", atMs, actorId, skill });
  for (const track of tracks) for (const { until } of track.dead) if (Number.isFinite(until)) items.push({ kind: "return", atMs: until, actorId: track.actorId });
  if (killedAt !== undefined) items.push({ kind: "kill", atMs: killedAt });
  return items.sort((a, b) => a.atMs - b.atMs);
}
