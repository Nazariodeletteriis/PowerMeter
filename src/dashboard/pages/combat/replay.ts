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
