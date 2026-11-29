// The PVP MOD's session log (PvpMod.tsx): your kills and the Abyss Points the game gives you, paired. Run the tests:
// node --test tests/pvp.test.ts
//
// The game sends no "AP for this kill": it sends your new AP total (`1B 56`, lib.rs `abyss-points`) about 60 ms after
// the death that gave it (packets_20261129_231712). A gain soon after one of your kills is that kill's; a gain with no
// kill of yours before it is an assist (another player's final hit on someone you fought). The game may split one
// reward in two updates (223188 then 223204, 335 ms apart): they add up on the same row.

/** A kill of yours (lib.rs `pvp-kill`): the final hit, yours or your summon's, on a player. */
export type PvpKill = { victim_id: number; name: string | null; ts: number };
export type PvpRow = { key: number; kind: "kill" | "assist"; ts: number; victim_id?: number; name?: string | null; ap?: number; apAt?: number };

/** A gain this long after a kill of yours goes to it. */
const KILL_MS = 3000;
/** A gain this soon after the last one adds to its row. */
const MERGE_MS = 1500;

let nextKey = 0;

/** New kills on top, newest first. */
export function addKills(rows: PvpRow[], kills: PvpKill[]): PvpRow[] {
  const fresh = kills.map((k): PvpRow => ({ key: nextKey++, kind: "kill", ...k })).reverse();
  return [...fresh, ...rows];
}

/** `gain` Abyss Points at `at` (ms): added to the row that just got some, or to a kill of yours just before, or a new assist row. */
export function addGain(rows: PvpRow[], gain: number, at: number): PvpRow[] {
  const give = (i: number) => rows.map((r, j) => (j === i ? { ...r, ap: (r.ap ?? 0) + gain, apAt: at } : r));
  const last = rows.findIndex((r) => r.apAt !== undefined);
  if (last >= 0 && at - rows[last].apAt! <= MERGE_MS) return give(last);
  const kill = rows.findIndex((r) => r.kind === "kill" && r.ap === undefined && r.ts <= at && at - r.ts <= KILL_MS);
  if (kill >= 0) return give(kill);
  return [{ key: nextKey++, kind: "assist", ts: at, ap: gain, apAt: at }, ...rows];
}
