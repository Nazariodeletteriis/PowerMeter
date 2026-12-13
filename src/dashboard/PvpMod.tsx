import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowCounterClockwiseIcon, CalendarPlusIcon, LockSimpleIcon, LockSimpleOpenIcon, XIcon } from "@phosphor-icons/react";
import type { Settings } from "./App";
import { errorText, initialLanguage, LANGUAGE_SETTING, translator } from "./i18n";
import { applyPalette } from "./pages/system/theme";
import { startMove, useLock } from "./pages/world/Minimap";
import { addGain, addKills, closeSession, newSeason, readPvpStore, seasonTotals, sessionTotals, withRows, type PvpKill, type PvpRow, type PvpStore } from "./pvpLog";
import "./pvpMod.css";

/** Second press on Reset or New season within this time does it. */
const CONFIRM_MS = 3000;

/**
 * Your Abyss grade (lib.rs `get_abyss_rank` / `abyss-rank`). `points` come at each zone change; `pos`/`total` (your
 * place in your class's ranking) and `next` (the grade above: its last position and that player's points) only once
 * the game's Rank window has been opened.
 */
type AbyssRank = { tier: number; points: number; pos: number | null; total: number | null; next: [tier: number, pos: number, points: number] | null };

/** Grade names by tier id (1 = highest), as the Global client shows them: never translated. 15-19 inferred from the order. */
const TIERS = [
  "Supreme Commander", "Commander", "Marshal", "General", "5-Star Officer", "4-Star Officer", "3-Star Officer", "2-Star Officer",
  "1-Star Officer", "First-Class Soldier", "Second-Class Soldier", "Third-Class Soldier", "Fourth-Class Soldier",
  "Fifth-Class Soldier", "Sixth-Class Soldier", "Seventh-Class Soldier", "Eighth-Class Soldier", "Ninth-Class Soldier", "Trainee",
];

/**
 * PVP MOD (window "pvpmod", powermeter.rs open_pvp_window): the players you kill while it is open, newest first,
 * with the Abyss Points they gave, and your deaths. The open session and the season are saved in the "pvp" store
 * (pvpLog.ts); lib.rs drains the kills every tick, open or not.
 */
export function PvpMod() {
  const [settings, setSettings] = useState<Settings>({});
  const [store, setStore] = useState<PvpStore>(() => readPvpStore(null, Date.now())!);
  // undefined while the saved store loads, false when it cannot be used (then the window works but never writes).
  const writable = useRef<boolean>(undefined);
  // What happened before the saved store came back: applied again on top of it.
  const pending = useRef<((s: PvpStore) => PvpStore)[]>([]);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const apply = (op: (s: PvpStore) => PvpStore) => {
    if (writable.current === undefined) pending.current.push(op);
    setStore(op);
  };
  const rows = (f: (rows: PvpRow[]) => PvpRow[]) => apply((s) => withRows(s, f(s.rows)));
  // Your Abyss Points total as last read (lib.rs `abyss-points`): each change after it is a gain. Unknown until the
  // first one; a login's snapshot is a new baseline, not points gained.
  const apTotal0 = useRef<number>(undefined);
  const [apKnown, setApKnown] = useState(false);
  const [rank, setRank] = useState<AbyssRank | null>(null);
  const [confirm, setConfirm] = useState<"reset" | "season" | null>(null);
  const [error, setError] = useState<string>();
  const run = (action: () => Promise<unknown>) => void action().catch((e) => setError(String(e)));
  const [locked, toggleLock] = useLock("pvpmod", run);

  useEffect(() => {
    // A failed read is not a missing file: null, so nothing is written over it.
    invoke<string | null>("pm_store_read", { name: "pvp" })
      .then((text) => readPvpStore(text, Date.now()), () => null)
      .then((saved) => {
        if (writable.current !== undefined) return;
        writable.current = saved !== null;
        const ops = pending.current;
        pending.current = [];
        setStore(ops.reduce((s, op) => op(s), saved ?? readPvpStore(null, Date.now())!));
      });
    invoke<Settings>("get_settings").then(setSettings, () => {});
    // An `abyss-rank` that lands before the reply is newer: keep it.
    invoke<AbyssRank | null>("get_abyss_rank").then((r) => setRank((cur) => cur ?? r), () => {});
    const stopRank = listen<AbyssRank>("abyss-rank", ({ payload }) => setRank(payload));
    const stopSettings = listen<{ key: string; value: string }>("setting-changed", ({ payload }) =>
      setSettings((s) => ({ ...s, [payload.key]: String(payload.value) })),
    );
    const stopKills = listen<PvpKill[]>("pvp-kill", ({ payload }) => rows((list) => addKills(list, payload)));
    const stopAp = listen<{ total: number; login: boolean }>("abyss-points", ({ payload }) => {
      const before = apTotal0.current;
      apTotal0.current = payload.total;
      setApKnown(true);
      const gain = before === undefined || payload.login ? 0 : payload.total - before;
      const now = Date.now();
      if (gain > 0) rows((list) => addGain(list, gain, now));
    });
    return () => {
      for (const stop of [stopSettings, stopKills, stopAp, stopRank]) void stop.then((f) => f(), () => {});
    };
  }, []);

  // Every change is saved, one write after the other so an older one never lands last.
  useEffect(() => {
    if (!writable.current) return;
    const text = JSON.stringify(store);
    saving.current = saving.current.then(() => invoke("pm_store_write", { name: "pvp", text })).catch((e) => setError(String(e)));
  }, [store]);

  useEffect(() => {
    if (!confirm) return;
    const id = window.setTimeout(() => setConfirm(null), CONFIRM_MS);
    return () => clearTimeout(id);
  }, [confirm]);

  const lang = initialLanguage(settings[LANGUAGE_SETTING]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => applyPalette(settings), [settings]);
  const t = translator(lang);

  const kills = store.rows;
  const session = sessionTotals(store);
  const season = seasonTotals(store);
  // AP saved with the session shows at once; otherwise unknown until the first total.
  const apTotal = apKnown || kills.some((k) => k.ap !== undefined) ? session.ap : undefined;
  const num = (n: number) => n.toLocaleString(lang);
  const seasonText = t("pvp.season", { k: num(season.kills), a: num(season.assists), d: num(season.deaths), ap: `+${num(season.ap)}` });
  const seasonSince = t("pvp.seasonSince", { date: new Date(store.seasonStart).toLocaleDateString(lang) });
  const tierName = (tier: number) => TIERS[tier - 1] ?? `Tier ${tier}`;
  // Rank Points still missing to pass the last holder of the grade above (as of the last Rank window read).
  const gap = rank?.next ? rank.next[2] - rank.points + 1 : 0;
  const nextText = rank?.next ? t(gap > 0 ? "pvp.rankNext" : "pvp.rankAhead", { n: num(gap), tier: tierName(rank.next[0]), pos: num(rank.next[1]) }) : undefined;
  const time = (ts: number) => new Date(ts).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  // First press arms, the second (within CONFIRM_MS) closes the session or the season.
  const press = (which: "reset" | "season", op: (s: PvpStore, now: number) => PvpStore) => {
    if (confirm !== which) return setConfirm(which);
    const now = Date.now();
    apply((s) => op(s, now));
    setConfirm(null);
  };
  const resetLabel = t(confirm === "reset" ? "pvp.resetConfirm" : "pvp.reset");
  const seasonLabel = t(confirm === "season" ? "pvp.newSeasonConfirm" : "pvp.newSeason");
  const seasonEmpty = !season.kills && !season.assists && !season.deaths && !season.ap;
  const lockLabel = t(locked ? "pvp.unlock" : "world.map.lock");

  return (
    <div className="pvWin">
      <header className="pvHead">
        <h1 className="pvTitle" data-locked={locked ? "" : undefined} onPointerDown={(e) => !locked && startMove(e, run)}>
          {t("overlays.pvp")}
        </h1>
        <button type="button" className="pvBtn" aria-pressed={locked} title={lockLabel} aria-label={lockLabel} onClick={toggleLock}>
          {locked ? <LockSimpleIcon aria-hidden="true" weight="fill" /> : <LockSimpleOpenIcon aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="pvBtn"
          data-confirm={confirm === "reset" ? "" : undefined}
          disabled={!kills.length}
          title={resetLabel}
          aria-label={resetLabel}
          onClick={() => press("reset", closeSession)}
        >
          <ArrowCounterClockwiseIcon aria-hidden="true" />
        </button>
        <button
          type="button"
          className="pvBtn"
          data-confirm={confirm === "season" ? "" : undefined}
          disabled={seasonEmpty}
          title={seasonLabel}
          aria-label={seasonLabel}
          onClick={() => press("season", newSeason)}
        >
          <CalendarPlusIcon aria-hidden="true" />
        </button>
        <button
          type="button"
          className="pvBtn"
          title={t("window.close")}
          aria-label={t("window.close")}
          onClick={() => run(() => invoke("close_overlay_window", { label: "pvpmod" }))}
        >
          <XIcon aria-hidden="true" />
        </button>
      </header>

      <dl className="pvStats">
        <div>
          <dt title={t("pvp.kills")}>{t("pvp.statKills")}</dt>
          <dd className="pvNum" aria-live="polite">
            {num(session.kills)}
          </dd>
        </div>
        <div>
          <dt title={t("pvp.assists")}>{t("pvp.assists")}</dt>
          <dd className="pvNum">{num(session.assists)}</dd>
        </div>
        <div>
          <dt title={t("pvp.deaths")}>{t("pvp.deaths")}</dt>
          <dd className="pvNum">{num(session.deaths)}</dd>
        </div>
        <div>
          <dt title={t("world.currency.abyssPoints")}>{t("world.currency.abyssPoints")}</dt>
          {apTotal === undefined ? (
            <dd className="pvNum pvPending">
              <span aria-hidden="true">—</span>
              <span className="pvNote">{t("pvp.apPending")}</span>
            </dd>
          ) : (
            <dd className="pvNum">{`+${num(apTotal)}`}</dd>
          )}
        </div>
      </dl>

      <p className="pvSeason" title={`${seasonText}\n${seasonSince}`}>
        {seasonText}
        <span className="srOnly">{` ${seasonSince}`}</span>
      </p>

      <section className="pvRank" aria-label={t("pvp.rank")}>
        {rank ? (
          <>
            <p className="pvRankHead">
              <span className="pvRankTier" title={tierName(rank.tier)}>
                {tierName(rank.tier)}
              </span>
              <span className="pvRankPts">{`${num(rank.points)} RP`}</span>
            </p>
            {rank.pos != null && rank.total != null && <p className="pvRankPos">{t("pvp.rankPos", { pos: num(rank.pos), total: num(rank.total) })}</p>}
            {rank.next ? (
              <>
                <p className="pvRankNext" title={nextText}>
                  {nextText}
                </p>
                <p className="pvNote pvRankNote">{t("pvp.rankNote")}</p>
              </>
            ) : (
              <p className="pvNote" title={t(rank.tier === 1 ? "pvp.rankTop" : "pvp.rankHint")}>
                {t(rank.tier === 1 ? "pvp.rankTop" : "pvp.rankHint")}
              </p>
            )}
          </>
        ) : (
          <p className="pvNote" title={t("pvp.rankNone")}>
            {t("pvp.rankNone")}
          </p>
        )}
      </section>

      {kills.length ? (
        <ol className="pvList" aria-label={t("pvp.recent")}>
          {kills.map((k) => {
            const name =
              k.kind === "assist" ? t("pvp.assist") : k.kind === "death" ? (k.name ? t("pvp.killedBy", { name: k.name }) : t("pvp.death")) : k.name || `#${k.victim_id}`;
            return (
              <li key={k.key} className="pvRow" data-kind={k.kind}>
                <span className="pvName" title={name}>
                  {name}
                </span>
                <time className="pvTime" dateTime={new Date(k.ts).toISOString()}>
                  {time(k.ts)}
                </time>
                {k.kind === "death" ? (
                  <span className="pvAp" />
                ) : typeof k.ap === "number" ? (
                  <span className="pvAp">{`+${k.ap.toLocaleString(lang)}`}</span>
                ) : (
                  <span className="pvAp" title={t("pvp.apPending")}>
                    <span aria-hidden="true">—</span>
                    <span className="srOnly">{t("pvp.apPending")}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="pvEmpty">
          <p>{t("pvp.empty")}</p>
          <p className="pvNote">{t("pvp.emptyHint")}</p>
        </div>
      )}

      {error && (
        <p className="pvError" role="alert">
          {errorText(t, error)}
          <button type="button" className="pvBtn" title={t("window.close")} aria-label={t("window.close")} onClick={() => setError(undefined)}>
            <XIcon aria-hidden="true" />
          </button>
        </p>
      )}
    </div>
  );
}
