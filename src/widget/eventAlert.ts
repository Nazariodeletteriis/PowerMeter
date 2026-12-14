// Event notice: at each lead chosen on the Timer page (any of 1, 3, 5 and 10 minutes, 10 by default) before an event
// of the Timer (rift, world bosses, Shugo festival, resets), the event popup (its own window, EventPopup.tsx) names it
// with a countdown, and the Timer's chime rings if the Timer's sound is on. Events muted on the Timer page give no
// notice; "Event alerts" off in the Controls window gives none at all.
// Same event rules and maths as the dashboard's Timer (gamedata_events + organizer/schedule.ts). Runs in the widget's
// window, which is open whenever the app is.
import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { chime, LEAD_KEY, leadList, MUTED_KEY, mutedNames, POPUP_KEY, SOUND_KEY, VOLUME_KEY } from "../dashboard/chime";
import { leadNotice, ONLINE_RELOAD, serverOnline, timerRules, type GameEvent, type ServerOnline } from "../dashboard/pages/organizer/schedule";

const RELOAD = 60 * 60e3; // the archive can bring new rules while the app runs
const OFF_KEY = "pm.eventAlerts.off"; // Controls window: "1" = no event notice

type I18n = { format?: (key: string, vars: Record<string, string>, fallback: string) => string };
const w = window as unknown as { A2_VIEW?: string; i18n?: I18n };

// index.html also hosts the details/history windows: the notice is the overlay's only.
if (w.A2_VIEW === "main") {
  let events: GameEvent[] = [];
  let online: ServerOnline[] = []; // the servers' return after the maintenance moves the week's boss times
  let loadedAt = -RELOAD;
  const seen = new Map<number, Set<number>>(); // by lead (ms): starts already rung
  // The settings follow every page live: update_settings broadcasts setting-changed to every window.
  let settings: Record<string, string> = {};
  const leads = () => leadList(settings[LEAD_KEY]).map((n) => n * 60e3);
  // Resets on the character's region clock, boss times moved by the week's server return.
  const rules = () => timerRules(events, settings["pm.region"], online);
  listen<{ key: string; value: string }>("setting-changed", ({ payload }) => {
    const before = leads();
    settings = { ...settings, [payload.key]: String(payload.value) };
    // A lead just added starts quiet: what is already inside it rang at a longer lead or is not wanted now.
    const added = leads().filter((l) => !before.includes(l));
    if (added.length) leadNotice(rules(), Date.now(), added, seen);
  }).catch(() => {});

  const say = (key: string, vars: Record<string, string>, fallback: string) => w.i18n?.format?.(key, vars, fallback) ?? fallback;
  // The popup is its own window at the bottom right of the screen (EventPopup.tsx, "eventpop"), like the pet card.
  // Names as a list: muting one on the Timer page takes it off the popup's queue at once.
  const showPopup = (names: string[], start: number, test = false) =>
    void emitTo("eventpop", "event-alert", { names, start, test }).catch(() => {});
  // "Preview" next to the popup switch in Settings: a short card (5 s countdown, then "started"), replaces itself.
  // A lethal boss mechanic coming (lib.rs, also sent to the event popup): one chime per batch, at the event volume.
  listen<{ lethal: boolean }[]>("mech-alert", ({ payload }) => {
    if (payload.some((m) => m.lethal)) chime(settings[VOLUME_KEY]);
  }).catch(() => {});
  listen("pm-event-popup-test", () => showPopup([say("pmWidget.eventPopupTest", {}, "Test popup")], Date.now() + 5e3, true)).catch(() => {});

  const tick = () => {
    const now = Date.now();
    if (now - loadedAt >= RELOAD) {
      loadedAt = now;
      // Not downloaded yet or a failed read: keep what we have and retry in a minute, not in an hour.
      invoke<GameEvent[]>("gamedata_events").then((e) => (events = e), () => (loadedAt = now - RELOAD + 60e3));
    }
    // Every start that rings now, earliest first: one chime, a popup line each (the popup keeps them in a queue).
    // Worked out also while off or muted, so turning a notice back on does not ring for what already went by.
    const muted = mutedNames(settings[MUTED_KEY]);
    const due = leadNotice(rules(), now, leads(), seen)
      .map((d) => ({ ...d, names: d.names.filter((n) => !muted.includes(n)) }))
      .filter((d) => d.names.length);
    if (settings[OFF_KEY] === "1" || !due.length) return;
    if (settings[SOUND_KEY] === "1") chime(settings[VOLUME_KEY]);
    if (settings[POPUP_KEY] !== "0") for (const d of due) showPopup(d.names, d.start);
  };
  // Ticks start once the settings are read (off, muted, leads); a failed read retries rather than ringing blind.
  const boot = () =>
    invoke<Record<string, string>>("get_settings").then(
      (s) => {
        settings = { ...s, ...settings };
        const readOnline = () => serverOnline().then((o) => (online = o), () => {}); // offline: keep the last ones
        // The first tick waits for the week's server return (5 s at most): ticking before it rang an event at its
        // usual time and again at the moved one.
        let started = false;
        const start = () => {
          if (started) return;
          started = true;
          tick();
          setInterval(tick, 1000);
        };
        readOnline().finally(start);
        setTimeout(start, 5000);
        setInterval(readOnline, ONLINE_RELOAD);
      },
      () => setTimeout(boot, 5000),
    );
  boot();
}
