import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowCounterClockwiseIcon, LockSimpleIcon, LockSimpleOpenIcon, XIcon } from "@phosphor-icons/react";
import type { Settings } from "./App";
import { errorText, initialLanguage, LANGUAGE_SETTING, translator } from "./i18n";
import { applyPalette } from "./pages/system/theme";
import { startMove, useLock } from "./pages/world/Minimap";
import { addGain, addKills, type PvpKill, type PvpRow } from "./pvpLog";
import "./pvpMod.css";

/** Second press on Reset within this time clears the session. */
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
 * with the Abyss Points they gave. Kept in this window only; lib.rs drains the kills every tick, open or not.
 */
export function PvpMod() {
  const [settings, setSettings] = useState<Settings>({});
  const [kills, setKills] = useState<PvpRow[]>([]);
  // Your Abyss Points total as last read (lib.rs `abyss-points`): each change after it is a gain. Unknown until the
  // first one; a login's snapshot is a new baseline, not points gained.
  const apTotal0 = useRef<number>(undefined);
  const [apKnown, setApKnown] = useState(false);
  const [rank, setRank] = useState<AbyssRank | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const run = (action: () => Promise<unknown>) => void action().catch((e) => setError(String(e)));
  const [locked, toggleLock] = useLock("pvpmod", run);

  useEffect(() => {
    invoke<Settings>("get_settings").then(setSettings, () => {});
    // An `abyss-rank` that lands before the reply is newer: keep it.
    invoke<AbyssRank | null>("get_abyss_rank").then((r) => setRank((cur) => cur ?? r), () => {});
    const stopRank = listen<AbyssRank>("abyss-rank", ({ payload }) => setRank(payload));
    const stopSettings = listen<{ key: string; value: string }>("setting-changed", ({ payload }) =>
      setSettings((s) => ({ ...s, [payload.key]: String(payload.value) })),
    );
    const stopKills = listen<PvpKill[]>("pvp-kill", ({ payload }) => setKills((list) => addKills(list, payload)));
    const stopAp = listen<{ total: number; login: boolean }>("abyss-points", ({ payload }) => {
      const before = apTotal0.current;
      apTotal0.current = payload.total;
      setApKnown(true);
      const gain = before === undefined || payload.login ? 0 : payload.total - before;
      const now = Date.now();
      if (gain > 0) setKills((list) => addGain(list, gain, now));
    });
    return () => {
      for (const stop of [stopSettings, stopKills, stopAp, stopRank]) void stop.then((f) => f(), () => {});
    };
  }, []);

  useEffect(() => {
    if (!confirm) return;
    const id = window.setTimeout(() => setConfirm(false), CONFIRM_MS);
    return () => clearTimeout(id);
  }, [confirm]);

  const lang = initialLanguage(settings[LANGUAGE_SETTING]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => applyPalette(settings), [settings]);
  const t = translator(lang);

  const killCount = kills.filter((k) => k.kind === "kill").length;
  const apTotal = apKnown ? kills.reduce((n, k) => n + (k.ap ?? 0), 0) : undefined;
  const num = (n: number) => n.toLocaleString(lang);
  const tierName = (tier: number) => TIERS[tier - 1] ?? `Tier ${tier}`;
  // Rank Points still missing to pass the last holder of the grade above (as of the last Rank window read).
  const gap = rank?.next ? rank.next[2] - rank.points + 1 : 0;
  const nextText = rank?.next ? t(gap > 0 ? "pvp.rankNext" : "pvp.rankAhead", { n: num(gap), tier: tierName(rank.next[0]), pos: num(rank.next[1]) }) : undefined;
  const time = (ts: number) => new Date(ts).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const reset = () => {
    if (!confirm) return setConfirm(true);
    setKills([]);
    setConfirm(false);
  };
  const resetLabel = t(confirm ? "pvp.resetConfirm" : "pvp.reset");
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
        <button type="button" className="pvBtn" data-confirm={confirm ? "" : undefined} disabled={!kills.length} title={resetLabel} aria-label={resetLabel} onClick={reset}>
          <ArrowCounterClockwiseIcon aria-hidden="true" />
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
          <dt>{t("pvp.kills")}</dt>
          <dd className="pvNum" aria-live="polite">
            {killCount}
          </dd>
        </div>
        <div>
          <dt>{t("world.currency.abyssPoints")}</dt>
          {apTotal === undefined ? (
            <dd className="pvNum pvPending">
              <span aria-hidden="true">—</span>
              <span className="pvNote">{t("pvp.apPending")}</span>
            </dd>
          ) : (
            <dd className="pvNum">{`+${apTotal.toLocaleString(lang)}`}</dd>
          )}
        </div>
      </dl>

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
            const name = k.kind === "assist" ? t("pvp.assist") : k.name || `#${k.victim_id}`;
            return (
              <li key={k.key} className="pvRow" data-kind={k.kind}>
                <span className="pvName" title={name}>
                  {name}
                </span>
                <time className="pvTime" dateTime={new Date(k.ts).toISOString()}>
                  {time(k.ts)}
                </time>
                {typeof k.ap === "number" ? (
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
