import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { BellRingingIcon } from "@phosphor-icons/react";
import type { Settings } from "./App";
import { MUTED_KEY, mutedNames } from "./chime";
import { initialLanguage, LANGUAGE_SETTING, translator } from "./i18n";
import { applyPalette } from "./pages/system/theme";
import { startMove } from "./pages/world/Minimap";
import "./eventPopup.css";

/** What the widget's event notice sends (src/widget/eventAlert.ts): the event names and their start (ms). */
type EventAlert = { names: string[]; start: number; test?: boolean };

const LEAVE_MS = 150; // .evPop.isLeaving transition
/** The card stays until the event starts, then says so this long. */
const AFTER_START_MS = 10_000;

const clock = (ms: number) => {
  const left = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
};

/**
 * The event popup over the game (window "eventpop", powermeter.rs open_pet_popup_on_start): transparent and
 * click-through like the pet card, a small card in the bottom right corner of the screen. When an event of the Timer
 * is about to start, it shows the event and a live countdown until it starts, says it started, then leaves.
 * A queue, one entry per start: the card shows the nearest, "+N" counts the others, and each new notice (another
 * event, or the same one at a shorter lead) brings the card in again.
 */
export function EventPopup() {
  const [settings, setSettings] = useState<Settings>({});
  const [alerts, setAlerts] = useState<(EventAlert & { at: number })[]>([]);
  const [shownAt, setShownAt] = useState(0); // key of the card: a new notice plays its entry again
  const [leaving, setLeaving] = useState(false);
  const [now, setNow] = useState(Date.now());
  const timers = useRef<number[]>([]);

  useEffect(() => {
    document.documentElement.classList.add("evDoc");
    invoke<Settings>("get_settings").then(setSettings, () => {});
    const stopSettings = listen<{ key: string; value: string }>("setting-changed", ({ payload }) => {
      setSettings((s) => ({ ...s, [payload.key]: String(payload.value) }));
      // "Event alerts" turned off in the Controls window: the queue goes too. An event muted on the Timer page leaves it.
      if (payload.key === "pm.eventAlerts.off" && String(payload.value) === "1") setAlerts([]);
      if (payload.key === MUTED_KEY) {
        const muted = mutedNames(String(payload.value));
        setAlerts((list) => list.map((a) => (a.test ? a : { ...a, names: a.names.filter((n) => !muted.includes(n)) })).filter((a) => a.names.length));
      }
    });
    const stopAlerts = listen<EventAlert>("event-alert", ({ payload }) => {
      const at = Date.now();
      // The Settings preview goes first and replaces the previous preview, so it never piles up as "+N".
      const rank = (a: EventAlert) => (a.test ? 0 : a.start);
      setAlerts((list) =>
        [...list.filter((a) => a.start !== payload.start && !(payload.test && a.test)), { ...payload, at }].sort((a, b) => rank(a) - rank(b)),
      );
      setShownAt(at);
      setLeaving(false);
    });
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      timers.current.splice(0).forEach(clearTimeout);
      clearInterval(tick);
      void stopSettings.then((f) => f(), () => {});
      void stopAlerts.then((f) => f(), () => {});
    };
  }, []);

  // The nearest entry stays until its event starts (+ AFTER_START_MS); the next one takes the card, the last one leaves.
  const first = alerts[0];
  useEffect(() => {
    if (!first) return;
    const id = window.setTimeout(() => {
      const drop = () => setAlerts((list) => list.filter((a) => a.start !== first.start));
      if (alerts.length > 1) return drop();
      setLeaving(true);
      timers.current.push(window.setTimeout(drop, LEAVE_MS));
    }, Math.max(0, first.start - Date.now()) + AFTER_START_MS);
    return () => clearTimeout(id);
  }, [first, alerts.length]);

  const lang = initialLanguage(settings[LANGUAGE_SETTING]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => applyPalette(settings), [settings]);
  const t = translator(lang);
  // Click-through, except while the card shows: then it takes the mouse to be moved (place kept under window.eventPop.*).
  const shown = !!first;
  useEffect(() => {
    getCurrentWindow().setIgnoreCursorEvents(!shown).catch(() => {});
  }, [shown]);

  if (!first) return null;
  const left = first.start - now;
  const more = alerts.length - 1;
  return (
    <div
      key={shownAt}
      className={`evPop${leaving ? " isLeaving" : ""}`}
      role="alert"
      onPointerDown={(e) => startMove(e, (action) => void action().catch(() => {}))}
    >
      <BellRingingIcon className="evPopIcon" weight="fill" aria-hidden="true" />
      <div className="evPopText">
        <span className="evPopLabel">
          {left > 0 ? t("events.startsIn") : t("events.started")}
          {more > 0 && ` · +${more}`}
        </span>
        <span className="evPopName">{first.names.join(", ")}</span>
      </div>
      {left > 0 && <span className="evPopTime">{clock(left)}</span>}
      {/* The time left before the start, from when the card came. */}
      <span className="evPopBar" style={{ transform: `scaleX(${Math.max(0, left) / Math.max(1, first.start - first.at)})` }} />
    </div>
  );
}
