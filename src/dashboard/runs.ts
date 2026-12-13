/**
 * Dungeon runs: boss fights of one dungeon (by name, all difficulties) with at most RUN_GAP between one and the next.
 * Each run is saved once formed (store "runs", src-tauri history/store.rs), so a fight keeps its run when the game
 * data or the rule change. Only matches are saved: a fight with no known dungeon is tried again at every read.
 * Older history is grouped the first time it is read; deleted fights drop out and an empty run goes.
 */
export const RUNS_V = 1;
export const RUN_GAP = 60 * 60e3;

export type RunRec = { id: string; dungeon: string; kind: string; fightIds: string[] };
export type RunStore = { v: number; runs: RunRec[] };

type Fight = { id: string; bossName: string; startTimeMs: number; durationMs: number; mobCode: number; mode?: string; isTrain?: boolean };
type Db = {
  dungeons: { dungeon_id: string; name: string | null; type_label?: string | null }[];
  bosses: { dungeon_id: string; boss_index: number; monster_id?: string | null; name: string | null }[];
};
/** A run as the pages show it: its fights (oldest first) and each boss's place in the dungeon. */
export type Run<F> = { key: string; dungeon: string; kind: string; fights: F[]; /** bossName → boss_index */ bosses: Record<string, number> };

/** Boss-mode fight; records saved before modes existed have no mode (boss, or train if isTrain). */
const isBoss = (f: Fight) => (f.mode ? f.mode === "boss" : !f.isTrain);

/** The saved store, or null when it cannot be read or comes from a newer app (then it is never overwritten). */
export function readRunStore(text: string | null | undefined): RunStore | null {
  if (!text) return { v: RUNS_V, runs: [] };
  try {
    const o = JSON.parse(text);
    if (!(typeof o?.v === "number" && o.v <= RUNS_V) || !Array.isArray(o.runs)) return null;
    const ok = (r: RunRec) => typeof r?.id === "string" && typeof r.dungeon === "string" && Array.isArray(r.fightIds) && r.fightIds.every((id) => typeof id === "string");
    return o.runs.every(ok) ? { v: RUNS_V, runs: o.runs.map((r: RunRec) => ({ ...r, kind: typeof r.kind === "string" ? r.kind : "" })) } : null;
  } catch {
    return null;
  }
}

/**
 * Fight `f`'s dungeon: by monster id, else by boss name, else a Nightmare dungeon named after the boss
 * (Nightmare entries carry no boss list).
 */
export function dungeonOf(f: Fight, db: Db): { dungeon: string; kind: string; index: number } | undefined {
  const b = db.bosses.find((x) => x.monster_id === String(f.mobCode)) ?? db.bosses.find((x) => !x.monster_id && x.name === f.bossName);
  const d = b ? db.dungeons.find((x) => x.dungeon_id === b.dungeon_id) : db.dungeons.find((x) => x.type_label === "Nightmare" && x.name === f.bossName);
  return d?.name ? { dungeon: d.name, kind: d.type_label ?? "", index: b?.boss_index ?? 1 } : undefined;
}

/**
 * Fight id → run, over the whole history (newest first, as the backend lists it). Saved runs keep their fights;
 * a new boss fight joins the run before it (same dungeon, within RUN_GAP), else the saved run right after it
 * (a boss the game data learned late, a fight file back), else starts one. `store` comes back with `changed`
 * when it needs saving.
 */
export function assignRuns<F extends Fight>(fights: F[], db: Db, saved: RunStore): { store: RunStore; changed: boolean; byFight: Map<string, Run<F>> } {
  const alive = new Set(fights.map((f) => f.id));
  const runs = saved.runs.map((r) => ({ ...r, fightIds: r.fightIds.filter((id) => alive.has(id)) })).filter((r) => r.fightIds.length);
  let changed = runs.length !== saved.runs.length || runs.some((r, i) => r.fightIds.length !== saved.runs[i].fightIds.length);
  const owner = new Map(runs.flatMap((r) => r.fightIds.map((id) => [id, r] as const)));
  const ids = new Set(runs.map((r) => r.id));
  const view = new Map<RunRec, Run<F>>();
  const byFight = new Map<string, Run<F>>();
  const chron = [...fights].reverse().filter(isBoss);
  /** The saved run of the next fight that has a dungeon, when it is `dungeon`'s and starts within RUN_GAP of `after`. */
  const nextRun = (i: number, dungeon: string, after: number) => {
    for (let j = i + 1; j < chron.length; j++) {
      const g = chron[j];
      const r = owner.get(g.id);
      if (!r && !dungeonOf(g, db)) continue;
      return r?.dungeon === dungeon && g.startTimeMs - after <= RUN_GAP ? r : undefined;
    }
  };
  let cur: RunRec | undefined;
  let end = 0;
  for (const [i, f] of chron.entries()) {
    const d = dungeonOf(f, db);
    let r = owner.get(f.id);
    if (!r) {
      // Fights outside dungeons (trash PVE sessions, field bosses) in between do not break a run.
      if (!d) continue;
      if (cur?.dungeon === d.dungeon && f.startTimeMs - end <= RUN_GAP) r = cur;
      else if ((r = nextRun(i, d.dungeon, f.startTimeMs + f.durationMs))) r.fightIds.unshift(f.id);
      else {
        let id = `run_${f.startTimeMs}`;
        for (let k = 2; ids.has(id); k++) id = `run_${f.startTimeMs}_${k}`;
        ids.add(id);
        runs.push((r = { id, dungeon: d.dungeon, kind: d.kind, fightIds: [] }));
      }
      if (!r.fightIds.includes(f.id)) r.fightIds.push(f.id);
      changed = true;
    }
    cur = r;
    end = f.startTimeMs + f.durationMs;
    let run = view.get(r);
    if (!run) view.set(r, (run = { key: r.id, dungeon: r.dungeon, kind: r.kind, fights: [], bosses: {} }));
    run.fights.push(f);
    run.bosses[f.bossName] = d?.index ?? run.bosses[f.bossName] ?? 1;
    byFight.set(f.id, run);
  }
  return { store: { v: RUNS_V, runs }, changed, byFight };
}
