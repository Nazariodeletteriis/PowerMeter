import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LockSimpleIcon, LockSimpleOpenIcon, XIcon } from "@phosphor-icons/react";
import type { Settings } from "./App";
import { errorText, initialLanguage, LANGUAGE_SETTING, translator } from "./i18n";
import { applyPalette } from "./pages/system/theme";
import { startMove, useLock } from "./pages/world/Minimap";
import { timerRules, upcomingWindows, useServerOnline, type EventWindow, type GameEvent } from "./pages/organizer/schedule";
import { clock, countdown, dayLabel, useNow } from "./pages/shugo/events";
import "./pvpMod.css";

const RELOAD = 60 * 60e3; // the archive can bring new rules while the app runs
const RETRY = 60e3; // not downloaded yet or a failed read: retry in a minute, not in an hour

/**
 * Event timer window ("timers", powermeter.rs open_timer_window): the next window of each event of the Timer, events
 * starting together on one row, running ones first; every event listed (the list scrolls). Times only: notices and chime stay in widget/eventAlert.ts.
 */
export function TimerWin() {
  const [settings, setSettings] = useState<Settings>({});
  const [events, setEvents] = useState<GameEvent[]>(); // undefined while the first read is on its way
  const [error, setError] = useState<string>();
  const run = (action: () => Promise<unknown>) => void action().catch((e) => setError(String(e)));
  const [locked, toggleLock] = useLock("timers", run);
  const now = useNow();
  const online = useServerOnline();

  useEffect(() => {
    invoke<Settings>("get_settings").then(setSettings, () => {});
    const stopSettings = listen<{ key: string; value: string }>("setting-changed", ({ payload }) =>
      setSettings((s) => ({ ...s, [payload.key]: String(payload.value) })),
    );
    // A failed read keeps the rules we have; "not downloaded" is the empty state, not an error.
    let dead = false;
    let id = 0;
    const load = () =>
      invoke<GameEvent[]>("gamedata_events").then(
        (e) => {
          setEvents(e);
          if (!dead) id = window.setTimeout(load, RELOAD);
        },
        (e) => {
          if (String(e).includes("not downloaded")) setEvents((cur) => cur ?? []);
          else setError(String(e));
          if (!dead) id = window.setTimeout(load, RETRY);
        },
      );
    load();
    return () => {
      dead = true;
      clearTimeout(id);
      void stopSettings.then((f) => f(), () => {});
    };
  }, []);

  const lang = initialLanguage(settings[LANGUAGE_SETTING]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => applyPalette(settings), [settings]);
  const t = translator(lang);

  // One row per start (upcoming) or per end (running, its countdown is to the end): the names sharing it, each once.
  const groups = new Map<string, { w: EventWindow; names: Set<string> }>();
  // Rules sharing a name (Arena of Tactics morning/evening, Argo) give one row: the running or nearest one.
  const byName = new Map<string, EventWindow>();
  for (const e of timerRules(events ?? [], settings["pm.region"], online)) {
    const w = upcomingWindows(e, now, 1)[0];
    const best = byName.get(e.name);
    if (w && (!best || (w.active && !best.active) || (w.active === best.active && w.start < best.start))) byName.set(e.name, w);
  }
  for (const [name, w] of byName) {
    const key = w.active ? `end ${w.end}` : `start ${w.start}`;
    const g = groups.get(key);
    if (g) g.names.add(name);
    else groups.set(key, { w, names: new Set([name]) });
  }
  const rows = [...groups]
    .sort(([, a], [, b]) => (a.w.active !== b.w.active ? (a.w.active ? -1 : 1) : a.w.active ? a.w.end - b.w.end : a.w.start - b.w.start));
  const today = dayLabel(now, now, lang);
  const lockLabel = t(locked ? "pvp.unlock" : "world.map.lock");

  return (
    <div className="pvWin">
      <header className="pvHead">
        <h1 className="pvTitle" data-locked={locked ? "" : undefined} onPointerDown={(e) => !locked && startMove(e, run)}>
          {t("nav.timers")}
        </h1>
        <button type="button" className="pvBtn" aria-pressed={locked} title={lockLabel} aria-label={lockLabel} onClick={toggleLock}>
          {locked ? <LockSimpleIcon aria-hidden="true" weight="fill" /> : <LockSimpleOpenIcon aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="pvBtn"
          title={t("window.close")}
          aria-label={t("window.close")}
          onClick={() => run(() => invoke("close_overlay_window", { label: "timers" }))}
        >
          <XIcon aria-hidden="true" />
        </button>
      </header>

      {events === undefined ? null : rows.length ? (
        <ol className="pvList" aria-label={t("nav.timers")}>
          {rows.map(([key, { w, names }]) => {
            const name = [...names].join(", ");
            const day = dayLabel(w.start, now, lang);
            return (
              // Inline grid: pvpMod.css gives the last column 56px (AP), too narrow for "Ends in 00:12:34" or "2d 04:20:00".
              <li key={key} className="pvRow" style={{ gridTemplateColumns: "minmax(0, 1fr) auto auto" }}>
                <span className="pvName" title={name}>
                  {name}
                </span>
                <time className="pvTime" dateTime={new Date(w.start).toISOString()}>
                  {day === today ? clock(w.start, lang) : `${day} ${clock(w.start, lang)}`}
                </time>
                <span className="pvAp" role="timer">
                  {w.active ? `${t("events.endsIn")} ${countdown(w.end - now, t)}` : countdown(w.start - now, t)}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="pvEmpty">
          <p>{t("events.timer.emptyTitle")}</p>
          <p className="pvNote">{t("events.timer.emptyText")}</p>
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
