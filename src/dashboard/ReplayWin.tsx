import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowsInIcon, ArrowsOutIcon } from "@phosphor-icons/react";
import type { Settings } from "./App";
import { errorText, initialLanguage, LANGUAGE_SETTING, translator } from "./i18n";
import { applyPalette } from "./pages/system/theme";
import { fightParty, useFight } from "./pages/combat/parts";
import FightReplay from "./pages/combat/FightReplay";

/** A saved fight's replay in a window of its own (lib.rs open_replay_window): F11 or the button for full screen, Esc leaves it. */
export function ReplayWin() {
  const id = (window as { __A2_FIGHT_ID__?: string }).__A2_FIGHT_ID__;
  const [settings, setSettings] = useState<Settings>();
  const [error, setError] = useState<string>();
  const [full, setFull] = useState(false);
  const onError = useCallback((e: unknown) => setError(String(e)), []);
  const rec = useFight(id, onError);
  const players = useMemo(() => (rec ? fightParty(rec, "") : []), [rec]);

  useEffect(() => {
    invoke<Settings>("get_settings").then(setSettings, () => setSettings({}));
  }, []);
  const lang = initialLanguage(settings?.[LANGUAGE_SETTING]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (settings) applyPalette(settings);
  }, [settings]);
  const t = translator(lang);

  const setFullscreen = (on: boolean) => getCurrentWindow().setFullscreen(on).then(() => setFull(on), onError);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "F11" && !(event.key === "Escape" && full)) return;
      event.preventDefault();
      setFullscreen(event.key === "F11" && !full);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [full]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <p className="card cbReplayEmpty" role="alert" style={{ margin: 12 }}>{errorText(t, error)}</p>;
  if (!rec || !settings) return <div className="skeleton" style={{ height: "calc(100vh - 24px)", margin: 12 }} />;
  const label = t(full ? "world.map.exitFullscreen" : "world.map.fullscreen");
  return (
    <FightReplay record={rec} players={players} t={t} lang={lang} detached
      action={
        <button type="button" className="btn sm" aria-pressed={full} title={full ? label : label + " (F11)"} aria-label={label} onClick={() => setFullscreen(!full)}>
          {full ? <ArrowsInIcon aria-hidden="true" /> : <ArrowsOutIcon aria-hidden="true" />}
        </button>
      } />
  );
}
