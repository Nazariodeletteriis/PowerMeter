// The PVP MOD's session log (PvpMod.tsx): your kills and the Abyss Points the game gives you, paired. Run the tests:
// node --test tests/pvp.test.ts
//
// The game sends no "AP for this kill": it sends your new AP total (`1B 56`, lib.rs `abyss-points`) about 60 ms after
// the death that gave it (packets_20261129_231712). A gain soon after one of your kills is that kill's; a gain with no
// kill of yours before it is an assist (another player's final hit on someone you fought). The game may split one
// reward in two updates (223188 then 223204, 335 ms apart): they add up on the same row.

/** A kill of yours (lib.rs `pvp-kill`): the final hit, yours or your summon's, on a player; `died`: your own death, named after the killer. */
export type PvpKill = { victim_id: number; name: string | null; ts: number; died?: boolean };
export type PvpRow = { key: number; kind: "kill" | "assist" | "death"; ts: number; victim_id?: number; name?: string | null; ap?: number; apAt?: number };

/** A gain this long after a kill of yours goes to it. */
const KILL_MS = 3000;
/** A gain this soon after the last one adds to its row. */
const MERGE_MS = 1500;

let nextKey = 0;

/**
 * New kills (and your deaths) on top, newest first. A kill of a player already killed by name within KILL_MS is the
 * same death seen again (ids change with the zone, so lib.rs's own check by id can miss it).
 */
export function addKills(rows: PvpRow[], kills: PvpKill[]): PvpRow[] {
  const fresh: PvpRow[] = [];
  for (const { died, ...k } of kills) {
    const kind = died ? "death" : "kill";
    const seen = (r: PvpRow) => r.kind === kind && !!k.name && r.name === k.name && Math.abs(k.ts - r.ts) <= KILL_MS;
    if (!fresh.some(seen) && !rows.some(seen)) fresh.unshift({ key: nextKey++, kind, ...k });
  }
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

// ---------- saved sessions (store "pvp", src-tauri history/store.rs) ----------
// The session is what the window shows (Reset closes it); a season is the sessions since "New season" was pressed.
// Only while the window is open: lib.rs drains kills every tick, and the first AP total after opening is a baseline.
export const PVP_V = 1;
/** Rows kept in the open session, sessions kept closed: the oldest go first. */
const MAX_ROWS = 500;
const MAX_SESSIONS = 1000;

export type PvpTotals = { kills: number; assists: number; deaths: number; ap: number };
export type PvpSession = PvpTotals & { start: number; end: number };
/** `carry`: the totals of the open session's rows dropped past MAX_ROWS, so its numbers never shrink. */
export type PvpStore = { v: number; seasonStart: number; start: number; rows: PvpRow[]; carry?: PvpTotals; sessions: PvpSession[]; seasons: PvpSession[] };

export function totals(rows: PvpRow[]): PvpTotals {
  const n = (kind: PvpRow["kind"]) => rows.filter((r) => r.kind === kind).length;
  return { kills: n("kill"), assists: n("assist"), deaths: n("death"), ap: rows.reduce((a, r) => a + (r.ap ?? 0), 0) };
}

const sum = (a: PvpTotals, b: PvpTotals): PvpTotals => ({ kills: a.kills + b.kills, assists: a.assists + b.assists, deaths: a.deaths + b.deaths, ap: a.ap + b.ap });

/** The open session: its rows and the ones already dropped. */
export const sessionTotals = (s: PvpStore) => (s.carry ? sum(totals(s.rows), s.carry) : totals(s.rows));

/** The season so far: its closed sessions and the open one. */
export const seasonTotals = (s: PvpStore) => s.sessions.filter((x) => x.start >= s.seasonStart).reduce(sum, sessionTotals(s));

/** The saved store (a new one when missing), or null when it cannot be read or comes from a newer app (then never overwritten). */
export function readPvpStore(text: string | null | undefined, now: number): PvpStore | null {
  if (!text) return { v: PVP_V, seasonStart: now, start: now, rows: [], sessions: [], seasons: [] };
  try {
    const o = JSON.parse(text);
    const ok = typeof o?.v === "number" && o.v <= PVP_V && typeof o.seasonStart === "number" && typeof o.start === "number";
    if (!ok || ![o.rows, o.sessions, o.seasons].every(Array.isArray)) return null;
    // Rows come back with keys past the saved ones, so new rows never share a key with them; a row without a
    // numeric key (a damaged file) is dropped, or every new key would be NaN.
    const rows = o.rows.filter((r: PvpRow) => Number.isFinite(r?.key));
    nextKey = Math.max(nextKey, ...rows.map((r: PvpRow) => r.key + 1));
    return { v: PVP_V, seasonStart: o.seasonStart, start: o.start, rows, carry: typeof o.carry?.kills === "number" ? o.carry : undefined, sessions: o.sessions, seasons: o.seasons };
  } catch {
    return null;
  }
}

/** The open session with new rows, the oldest dropped past MAX_ROWS (their totals kept in `carry`). */
export function withRows(s: PvpStore, rows: PvpRow[]): PvpStore {
  if (rows.length <= MAX_ROWS) return { ...s, rows };
  const dropped = totals(rows.slice(MAX_ROWS));
  return { ...s, rows: rows.slice(0, MAX_ROWS), carry: s.carry ? sum(s.carry, dropped) : dropped };
}

/** Reset: the open session is saved as closed (when anything happened) and an empty one opens. */
export function closeSession(s: PvpStore, now: number): PvpStore {
  const sessions = s.rows.length ? [...s.sessions, { start: s.start, end: now, ...sessionTotals(s) }].slice(-MAX_SESSIONS) : s.sessions;
  return { ...s, start: now, rows: [], carry: undefined, sessions };
}

/** New season: the open session closes and the season's totals are saved; the next one starts now. */
export function newSeason(s: PvpStore, now: number): PvpStore {
  const closed = closeSession(s, now);
  return { ...closed, seasonStart: now, seasons: [...s.seasons, { start: s.seasonStart, end: now, ...seasonTotals(s) }] };
}
