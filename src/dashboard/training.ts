/**
 * Trainer attempts on the dummies, saved in the "training" store (src-tauri history/store.rs): the goal last picked
 * and every finished attempt. The personal best is the attempt with the highest DPS for the same character, class
 * and goal (reaching a damage goal sooner is a higher DPS too).
 */
export const TRAINING_V = 1;
/** Attempts kept, oldest dropped first. */
export const MAX_ATTEMPTS = 300;

/** Free: until Stop. Time: stops at `sec`. Damage: stops when `amount` is dealt. */
export type Goal = { kind: "free" } | { kind: "time"; sec: number } | { kind: "dmg"; amount: number };
export type Attempt = { at: number; who: string; job: string; goal: string; dmg: number; dps: number; ms: number; target: string };
export type TrainingStore = { v: number; goal: Goal; attempts: Attempt[] };

export const goalKey = (g: Goal) => (g.kind === "time" ? `t${g.sec}` : g.kind === "dmg" ? `d${g.amount}` : "free");

/** The saved store, or null when it cannot be read or comes from a newer app (then it is never overwritten). */
export function readTrainingStore(text: string | null | undefined): TrainingStore | null {
  if (!text) return { v: TRAINING_V, goal: { kind: "free" }, attempts: [] };
  try {
    const o = JSON.parse(text);
    if (!(typeof o?.v === "number" && o.v <= TRAINING_V) || !Array.isArray(o.attempts)) return null;
    const g = o.goal;
    const goal: Goal = g?.kind === "time" && g.sec > 0 ? { kind: "time", sec: g.sec } : g?.kind === "dmg" && g.amount > 0 ? { kind: "dmg", amount: g.amount } : { kind: "free" };
    return { v: TRAINING_V, goal, attempts: o.attempts };
  } catch {
    return null;
  }
}

/** Whether a running attempt has reached its goal: the time is up, or the damage is dealt. */
export function reached(g: Goal, cur: { dmg: number; ms: number }) {
  return g.kind === "time" ? cur.ms >= g.sec * 1000 : g.kind === "dmg" ? cur.dmg >= g.amount : false;
}

/** The best attempt of `who` (with class `job`) on goal `goal`. */
export function personalBest(store: TrainingStore, who: string, job: string, goal: string): Attempt | undefined {
  let best: Attempt | undefined;
  for (const a of store.attempts) if (a.who === who && a.job === job && a.goal === goal && (!best || a.dps > best.dps)) best = a;
  return best;
}

/** Saves a finished attempt; `best` when it beats the earlier personal best (the first attempt is one). */
export function addAttempt(store: TrainingStore, a: Attempt): { store: TrainingStore; best: boolean } {
  const pb = personalBest(store, a.who, a.job, a.goal);
  return { store: { ...store, attempts: [...store.attempts, a].slice(-MAX_ATTEMPTS) }, best: !pb || a.dps > pb.dps };
}

/** The series: attempts of `who`/`job` on `goal` since `since` (the trainer's opening), oldest first. */
export function series(store: TrainingStore, who: string, job: string, goal: string, since: number): Attempt[] {
  return store.attempts.filter((a) => a.at >= since && a.who === who && a.job === job && a.goal === goal);
}
