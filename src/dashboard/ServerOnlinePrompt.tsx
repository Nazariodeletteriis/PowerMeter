import { useEffect, useState } from "react";
import type { T } from "./i18n";
import { useEntitlement } from "./entitlement";
import { callAdmin, Confirm } from "./pages/admin/lib";
import { lastWeeklyReset } from "./pages/organizer/resets";
import { serverOnline, USUAL_RETURN, type ServerOnline } from "./pages/organizer/schedule";
import "./pages/admin/admin.css";

const DAY = 86_400_000;
/** `ms` as a datetime-local value (the PC's wall clock). */
const localInput = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * Admins only, on the day after the weekly reset: "when did the servers come back online?", until the week has an
 * answer for the admin's region. Saved on the server (PUT /admin/api/server-online); every app moves that week's
 * boss times by it (schedule.ts timerRules). Closing asks again at the next start of the app.
 */
export function ServerOnlinePrompt({ t, region }: { t: T; region?: string }) {
  const admin = useEntitlement()?.admin === true;
  const [online, setOnline] = useState<ServerOnline[]>(); // undefined until read: never ask while offline
  const [closed, setClosed] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!admin) return;
    const load = () => {
      setNow(Date.now());
      serverOnline().then(setOnline, () => {});
    };
    load();
    const id = setInterval(load, 10 * 60e3);
    return () => clearInterval(id);
  }, [admin]);

  const code = region === "us-na" ? "NA" : "EU";
  const reset = lastWeeklyReset(new Date(now), region).getTime();
  const [value, setValue] = useState("");
  const answered = online?.some((o) => o.region === code && o.onlineAt >= reset);
  const ask = admin && online && !answered && !closed && now - reset < DAY;
  useEffect(() => {
    if (ask) setValue(localInput(reset + USUAL_RETURN));
  }, [ask, reset]);
  if (!ask) return null;

  const at = new Date(value).getTime();
  return (
    <Confirm
      t={t}
      title={t("admin.online.title")}
      confirm={t("admin.online.save")}
      valid={at > reset && at <= Date.now() + 5 * 60e3}
      run={async () => {
        await callAdmin("PUT", "/server-online", { region: code, onlineAt: at });
        setOnline((o) => [...(o ?? []), { region: code, weekOf: "", onlineAt: at }]);
      }}
      onClose={() => setClosed(true)}
    >
      <p className="admMuted">{t("admin.online.text", { region: code })}</p>
      <label className="field">
        {t("admin.online.field")}
        <input className="input" type="datetime-local" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
        <span className="admHint">{t("admin.online.hint")}</span>
      </label>
    </Confirm>
  );
}
