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
/** Run speed. A gap between two places longer than this move takes is time stood still: hold, then move. */
const RUN_CM_PER_MS = 0.75;
/** Margin around the arena, as a share of its side, and its smallest side (one still actor). */
const ARENA_MARGIN = 0.06;
const ARENA_MIN_CM = 2000;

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

/** Square around the places (0.5th to 99.5th percentile on each axis, so a lone straggler does not shrink the rest). */
export function arenaBox(tracks: readonly ArenaTrack[]) {
  const xs = tracks.flatMap((track) => track.spots.map((spot) => spot.x)).sort((a, b) => a - b);
  const ys = tracks.flatMap((track) => track.spots.map((spot) => spot.y)).sort((a, b) => a - b);
  if (!xs.length) return undefined;
  const range = (values: number[]) => [values[Math.floor(values.length * 0.005)], values[Math.ceil(values.length * 0.995) - 1]];
  const [x0, x1] = range(xs);
  const [y0, y1] = range(ys);
  const side = Math.max(ARENA_MIN_CM, x1 - x0, y1 - y0) * (1 + 2 * ARENA_MARGIN);
  return { x: (x0 + x1 - side) / 2, y: (y0 + y1 - side) / 2, side };
}

/** Damage per second across equal slices of elapsed time. */
export function replayDamageSeries(events: readonly ReplayEvent[], durationMs: number) {
  const points = Array<number>(60).fill(0);
  const sliceMs = Math.max(1, durationMs) / points.length;
  for (const event of events) {
    if (event.kind === "hit" && event.damage !== null) {
      const index = Math.min(points.length - 1, Math.floor(event.atMs / sliceMs));
      points[index] += (event.damage * 1000) / sliceMs;
    }
  }
  return points;
}
