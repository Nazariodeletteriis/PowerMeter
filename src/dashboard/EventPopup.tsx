import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { BellRingingIcon, SkullIcon, WarningIcon } from "@phosphor-icons/react";
import type { Settings } from "./App";
import { MUTED_KEY, mutedNames } from "./chime";
import MECHANICS from "../data/bossMechanics.json";
import { initialLanguage, LANGUAGE_SETTING, translator } from "./i18n";
import { applyPalette } from "./pages/system/theme";
import { startMove } from "./pages/world/Minimap";
import "./eventPopup.css";

/** What the widget's event notice sends (src/widget/eventAlert.ts): the event names and their start (ms). */
type EventAlert = { names: string[]; start: number; test?: boolean };
/** A boss mechanic about to land (lib.rs tick, combat::boss_scene): its table id or "enrage", and the hit (epoch ms). */
type MechAlert = { boss: number; id: string; lethal: boolean; impact: number };
/** One card of the queue: an event notice, or a mechanic (`mech`, `start` = its hit, no names). */
type Entry = EventAlert & { at: number; mech?: { boss: number; id: string; lethal: boolean } };

const MECH_NAMES = new Map(Object.values(MECHANICS.bosses).flatMap((boss) => boss.skills.map((skill) => [skill.id, skill.name] as const)));

const LEAVE_MS = 150; // .evPop.isLeaving transition
/** The card stays until the event starts, then says so this long. */
const AFTER_START_MS = 10_000;
/** A mechanic's card says "now" this long after its hit. */
const AFTER_HIT_MS = 1500;
const MECH_TICK_MS = 250; // .evPop.isMech .evPopBar transition
/** Settings preview first, then mechanics (they land in seconds), then events; each kind nearest first. */
const rank = (a: Entry) => (a.test ? 0 : a.mech ? 1 : 2);
const byRank = (a: Entry, b: Entry) => rank(a) - rank(b) || a.start - b.start;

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
  const [alerts, setAlerts] = useState<Entry[]>([]);
  const [shownAt, setShownAt] = useState(0); // key of the card: a new notice plays its entry again
  const [leaving, setLeaving] = useState(false);
  const [now, setNow] = useState(Date.now());
  const timers = useRef<number[]>([]);
  // The listeners below are set once: they read the settings through this.

  useEffect(() => {
    document.documentElement.classList.add("evDoc");
    invoke<Settings>("get_settings").then(setSettings, () => {});
    const stopSettings = listen<{ key: string; value: string }>("setting-changed", ({ payload }) => {
      setSettings((s) => ({ ...s, [payload.key]: String(payload.value) }));
      // "Event alerts" turned off in the Controls window: the queue goes too. An event muted on the Timer page leaves it.
      if (payload.key === "pm.eventAlerts.off" && String(payload.value) === "1") setAlerts((list) => list.filter((a) => a.mech));
      if (payload.key === "pm.mechAlerts.off" && String(payload.value) === "1") setAlerts((list) => list.filter((a) => !a.mech));
      if (payload.key === MUTED_KEY) {
        const muted = mutedNames(String(payload.value));
        setAlerts((list) =>
          list.map((a) => (a.test || a.mech ? a : { ...a, names: a.names.filter((n) => !muted.includes(n)) })).filter((a) => a.mech || a.names.length),
        );
      }
    });
    const stopAlerts = listen<EventAlert>("event-alert", ({ payload }) => {
      const at = Date.now();
      // The Settings preview goes first and replaces the previous preview, so it never piles up as "+N".
      setAlerts((list) =>
        [...list.filter((a) => a.mech || (a.start !== payload.start && !(payload.test && a.test))), { ...payload, at }].sort(byRank),
      );
      setShownAt(at);
      setLeaving(false);
    });
    // Each mechanic comes once, when due, and none while they are off (lib.rs). The lethal ones' chime rings from the
    // widget's window (src/widget/eventAlert.ts), which the user clicks: this one never is, and could stay muted.
    const stopMech = listen<MechAlert[]>("mech-alert", ({ payload }) => {
      const at = Date.now();
      setNow(at);
      setAlerts((list) => [...list, ...payload.map((m) => ({ names: [], start: m.impact, at, mech: { boss: m.boss, id: m.id, lethal: m.lethal } }))].sort(byRank));
      setShownAt(at);
      setLeaving(false);
    });
    // The boss died or wiped: what it still had coming will not land.
    const stopClear = listen<number[]>("mech-clear", ({ payload }) => {
      setAlerts((list) => list.filter((a) => !a.mech || !payload.includes(a.mech.boss)));
    });
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      timers.current.splice(0).forEach(clearTimeout);
      clearInterval(tick);
      void stopSettings.then((f) => f(), () => {});
      void stopAlerts.then((f) => f(), () => {});
      void stopMech.then((f) => f(), () => {});
      void stopClear.then((f) => f(), () => {});
    };
  }, []);

  // The first entry stays until its event starts (+ AFTER_START_MS) or its mechanic lands (+ AFTER_HIT_MS); the next
  // one takes the card, the last one leaves.
  const first = alerts[0];
  useEffect(() => {
    if (!first) return;
    // A mechanic already past its hit (queued behind another) leaves at once, not 1.5 s after it shows.
    const wait = first.mech ? Math.max(0, first.start + AFTER_HIT_MS - Date.now()) : Math.max(0, first.start - Date.now()) + AFTER_START_MS;
    const id = window.setTimeout(() => {
      const drop = () => setAlerts((list) => list.filter((a) => a !== first));
      if (alerts.length > 1) return drop();
      setLeaving(true);
      timers.current.push(window.setTimeout(drop, LEAVE_MS));
    }, wait);
    // A mechanic's seconds count to the hit, not to the free-running second's tick.
    const fine = first.mech ? window.setInterval(() => setNow(Date.now()), MECH_TICK_MS) : 0;
    return () => {
      clearTimeout(id);
      clearInterval(fine);
    };
  }, [first, alerts.length]);

  const lang = initialLanguage(settings[LANGUAGE_SETTING]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => applyPalette(settings), [settings]);
  const t = translator(lang);
  // Click-through, except while an event card shows: then it takes the mouse to be moved (place kept under
  // window.eventPop.*). A mechanic card stays click-through: it comes every few seconds in a fight.
  const shown = !!first && !first.mech;
  useEffect(() => {
    getCurrentWindow().setIgnoreCursorEvents(!shown).catch(() => {});
  }, [shown]);

  if (!first) return null;
  const left = first.start - now;
  const more = alerts.length - 1;
  const mech = first.mech;
  const Icon = !mech ? BellRingingIcon : mech.lethal ? SkullIcon : WarningIcon;
  return (
    <div
      key={shownAt}
      className={`evPop${mech ? " isMech" : ""}${mech?.lethal ? " isLethal" : ""}${leaving ? " isLeaving" : ""}`}
      role="alert"
      onPointerDown={(e) => startMove(e, (action) => void action().catch(() => {}))}
    >
      <Icon className="evPopIcon" weight="fill" aria-hidden="true" />
      <div className="evPopText">
        <span className="evPopLabel">
          {mech ? t(mech.lethal ? "mech.lethal" : "mech.incoming") : left > 0 ? t("events.startsIn") : t("events.started")}
          {more > 0 && ` · +${more}`}
        </span>
        <span className="evPopName">{!mech ? first.names.join(", ") : mech.id === "enrage" ? t("mech.name.enrage") : MECH_NAMES.get(mech.id) ?? mech.id}</span>
        {mech && <span className="evPopTip">{t(`mech.tip.${mech.id}`)}</span>}
      </div>
      {(left > 0 || mech) && <span className="evPopTime">{left > 0 ? clock(left) : t("mech.now")}</span>}
      {/* The time left before the start or the hit, from when the card came. */}
      <span className="evPopBar" style={{ transform: `scaleX(${Math.max(0, left) / Math.max(1, first.start - first.at)})` }} />
    </div>
  );
}
