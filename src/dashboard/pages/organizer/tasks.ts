// The Activities page's store, per character: the user's own tasks and their ticks (in settings, so every window and
// every restart sees them), and the counters the widget last read from the game (src/widget/charBar.ts, localStorage).
// A tick is the time it was made: a daily or weekly one counts until the reset of the character's region passes, so
// nothing has to clear them at the reset (the app may well be closed then). Pure: importing it runs nothing.
import { lastDailyReset, lastWeeklyReset } from "./resets.ts";

export const CYCLES = ["daily", "weekly", "seasonal", "custom"] as const;
export type Cycle = (typeof CYCLES)[number];
export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];
export type Task = { id: string; name: string; cycle: Cycle; priority: Priority };
/** Character id → task id → when it was ticked (ms). Keyed by id: renaming or reordering characters keeps them. */
export type Ticks = Record<string, Record<string, number>>;

export const TASKS_KEY = "pm.tasks";
export const TICKS_KEY = "pm.taskTicks";
export const TASK_NAME_MAX = 80;

const parse = (raw: string | null | undefined): unknown => {
  try {
    return JSON.parse(raw ?? "");
  } catch {
    return undefined; // missing or hand-edited: nothing
  }
};
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function readTasks(raw: string | null | undefined): Task[] {
  const list = parse(raw);
  if (!Array.isArray(list)) return [];
  return list.filter(
    (t): t is Task =>
      isObject(t) &&
      typeof t.id === "string" &&
      typeof t.name === "string" &&
      !!t.name.trim() &&
      CYCLES.includes(t.cycle as Cycle) &&
      PRIORITIES.includes(t.priority as Priority),
  );
}

export function readTicks(raw: string | null | undefined): Ticks {
  const all = parse(raw);
  if (!isObject(all)) return {};
  const out: Ticks = {};
  for (const [char, ticks] of Object.entries(all)) {
    if (!isObject(ticks)) continue;
    out[char] = Object.fromEntries(Object.entries(ticks).filter(([, at]) => Number.isFinite(at))) as Record<string, number>;
  }
  return out;
}

/** Ticked and still in its cycle: daily and weekly until their reset passes, seasonal and custom until unticked. */
export function isDone(cycle: Cycle, tickedAt: number | undefined, now: Date, region?: string): boolean {
  if (tickedAt === undefined) return false;
  if (cycle === "daily") return tickedAt >= lastDailyReset(now, region).getTime();
  if (cycle === "weekly") return tickedAt >= lastWeeklyReset(now, region).getTime();
  return true;
}

/** The ticks with one set (at `now`) or cleared. */
export function tick(ticks: Ticks, charId: string, taskId: string, on: boolean, now: number): Ticks {
  const { [taskId]: _old, ...rest } = ticks[charId] ?? {};
  return { ...ticks, [charId]: on ? { ...rest, [taskId]: now } : rest };
}

export const newTaskId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function addTask(tasks: Task[], name: string, cycle: Cycle, priority: Priority = "medium"): Task[] {
  const trimmed = name.trim().slice(0, TASK_NAME_MAX);
  return trimmed ? [...tasks, { id: newTaskId(), name: trimmed, cycle, priority }] : tasks;
}

/** The task gone, and its ticks on every character with it. */
export function removeTask(tasks: Task[], ticks: Ticks, id: string): [Task[], Ticks] {
  const left: Ticks = {};
  for (const [char, t] of Object.entries(ticks)) left[char] = Object.fromEntries(Object.entries(t).filter(([k]) => k !== id));
  return [tasks.filter((t) => t.id !== id), left];
}

/** A counter as the game shows it, "base (+charged) / max": "–" when not known (never 0), no max when it is unknown. */
export function counterText(value: [number, number] | undefined, max: number | null): string {
  if (!value) return "–";
  return `${value[0]} (+${value[1]})${max === null ? "" : ` / ${max}`}`;
}

/**
 * The widget saves counters by name: with a name shared by several characters (an EU and an NA one) they are one
 * character's only, the first of `owners` (the one in game, the active one) among them; the others have none rather
 * than another's.
 */
export function ownsCounters(list: { id: string; name: string }[], c: { id: string; name: string }, owners: (string | undefined)[]) {
  const same = (s: string) => s.trim().toLowerCase();
  const twins = list.filter((x) => same(x.name) === same(c.name));
  if (twins.length < 2) return true;
  const ids = owners.filter((id) => id !== undefined && twins.some((x) => x.id === id));
  return ids[0] === c.id;
}

/**
 * The counters the widget saved for a character (`pm.counters.<name>`): id → [base, charged], and `at`, when the game
 * last sent them (older saves have none: when is not known). A counter not in it is not known, which is not 0.
 */
export function counterSnapshot(raw: string | null | undefined): { values: Record<string, [number, number]>; at?: number } {
  const saved = parse(raw);
  if (!isObject(saved)) return { values: {} };
  const values: Record<string, [number, number]> = {};
  for (const [id, v] of Object.entries(saved)) {
    if (Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1])) values[id] = [v[0], v[1]];
  }
  return Number.isFinite(saved.at) ? { values, at: saved.at as number } : { values };
}
