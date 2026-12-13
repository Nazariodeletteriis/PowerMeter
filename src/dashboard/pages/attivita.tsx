import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CheckIcon, GridFourIcon, ListChecksIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { COUNTERS, REMEMBER_KEY } from "../../widget/counterDefs";
import { activeId, readCharacters, type Character } from "../characters";
import { REGIONS } from "../Onboarding";
import { EmptyState } from "../ui";
import "./organizer/organizer.css";
import { resetTime } from "./organizer/resets";
import {
  addTask,
  counterSnapshot,
  counterText,
  isDone,
  ownsCounters,
  PRIORITIES,
  readTasks,
  readTicks,
  removeTask,
  TASK_NAME_MAX,
  TASKS_KEY,
  tick,
  TICKS_KEY,
  type Cycle,
  type Priority,
  type Task,
} from "./organizer/tasks";
import type { PageProps } from "./types";

const TABS: [Cycle, string][] = [
  ["daily", "organizer.tabDaily"],
  ["weekly", "organizer.tabWeekly"],
  ["seasonal", "organizer.tabSeasonal"],
  ["custom", "organizer.tabCustom"],
];
const PRIORITY: Record<Priority, [label: string, color: string]> = {
  high: ["organizer.priorityHigh", "#FF6B6B"],
  medium: ["organizer.priorityMedium", "#E8B03A"],
  low: ["organizer.priorityLow", "var(--pm-t3)"],
};
/** Counters come from the widget's window (localStorage) and ticks expire at the reset: both re-read on this clock. */
const REFRESH_MS = 5000;

/**
 * pg.attivita: the user's tasks per character (organizer/tasks.ts), with the game's counters on top, read only.
 * List view = the active character; matrix = every character, one column each.
 */
export default function Attivita({ t, lang, settings, save, run }: PageProps) {
  const [tab, setTab] = useState<Cycle>("daily");
  const [matrix, setMatrix] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  // save() updates settings only once the backend has it: two quick clicks would both start from the old value and
  // the second would drop the first. The last value written wins until settings catch up.
  const latest = useRef<Record<string, string>>({});
  // Esc closes the field: focus goes back to "Add task", not to the page.
  const refocusAdd = useRef(false);
  const read = (key: string) => latest.current[key] ?? settings[key];
  const write = (key: string, value: string) => {
    latest.current[key] = value;
    run(() =>
      save(key, value).finally(() => {
        if (latest.current[key] === value) delete latest.current[key];
      }),
    );
  };

  const list = readCharacters(settings);
  const active = activeId(settings, list);
  const char = list.find((c) => c.id === active);
  if (!char) {
    return (
      <section className="card">
        <EmptyState icon={<ListChecksIcon aria-hidden="true" />} title={t("roster.empty")} />
      </section>
    );
  }

  // Handlers re-read the store when they run: two clicks within one render must not both start from its values.
  const tasksNow = () => readTasks(read(TASKS_KEY));
  const ticksNow = () => readTicks(read(TICKS_KEY));
  const tasks = tasksNow();
  const ticks = ticksNow();
  const shown = tasks.filter((x) => x.cycle === tab);
  const date = new Date(now);
  const done = (task: Task, c: Character, all = ticks, at = date) => isDone(task.cycle, all[c.id]?.[task.id], at, c.region);
  const toggle = (task: Task, c: Character) => {
    const all = ticksNow();
    write(TICKS_KEY, JSON.stringify(tick(all, c.id, task.id, !done(task, c, all, new Date()), Date.now())));
  };
  const saveTasks = (next: Task[]) => write(TASKS_KEY, JSON.stringify(next));
  const cyclePriority = (task: Task) => {
    const p = PRIORITIES[(PRIORITIES.indexOf(task.priority) + 1) % PRIORITIES.length];
    saveTasks(tasksNow().map((x) => (x.id === task.id ? { ...x, priority: p } : x)));
  };
  const remove = (task: Task) => {
    const [nextTasks, nextTicks] = removeTask(tasksNow(), ticksNow(), task.id);
    saveTasks(nextTasks);
    write(TICKS_KEY, JSON.stringify(nextTicks));
  };
  const add = (name: string) => {
    const all = tasksNow();
    const next = addTask(all, name, tab);
    if (next !== all) saveTasks(next);
    setDraft("");
  };

  const counters = (c: Character) =>
    counterSnapshot(ownsCounters(list, c, [active]) ? localStorage.getItem(REMEMBER_KEY + c.name) : null);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const since = (at: number) => {
    const s = Math.max(0, Math.round((now - at) / 1000));
    if (s < 60) return rtf.format(0, "second");
    if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
    if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
    return rtf.format(-Math.floor(s / 86400), "day");
  };
  const seen = (snap: { values: object; at?: number }) =>
    snap.at !== undefined ? t("organizer.seenAgo", { ago: since(snap.at) }) : t("organizer.seenUnknown");
  const counterLabel = (key: string, fallback: string) => t(`overlays.${key}`) || fallback;

  const region = (REGIONS.find((r) => r.value === char.region) ?? REGIONS[0]).label;
  const mine = counters(char);

  return (
    <>
      <div className="orgTabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" className="orgTab" aria-selected={id === tab} onClick={() => setTab(id)}>
            {t(label)}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: "var(--pm-t3)", marginRight: 10 }}>
          {t("organizer.autoReset", { region, time: resetTime(date, char.region) })}
        </span>
        <button
          type="button"
          style={{
            height: 30,
            padding: "0 10px",
            borderRadius: 6,
            border: "1px solid var(--pm-line)",
            background: "transparent",
            color: "var(--pm-t1)",
            cursor: "pointer",
            fontSize: 12,
            marginBottom: 4,
            flex: "none",
            whiteSpace: "nowrap",
          }}
          onClick={() => setMatrix(!matrix)}
        >
          <GridFourIcon aria-hidden="true" style={{ verticalAlign: "-0.125em" }} /> {t(matrix ? "organizer.listView" : "organizer.matrixView")}
        </button>
      </div>

      {matrix ? (
        <div className="orgMatrix" role="table" style={{ "--cols": list.length } as CSSProperties}>
          <div role="row">
            <span role="columnheader">{t("organizer.colTask")}</span>
            {list.map((c) => (
              <span key={c.id} role="columnheader" style={{ textAlign: "center" }}>
                {c.name}
              </span>
            ))}
          </div>
          {COUNTERS.map(([id, max, key, fallback, icon]) => (
            <div key={id} role="row">
              <span role="rowheader" className="orgGameName">
                <img src={icon} alt="" />
                {counterLabel(key, fallback)}
              </span>
              {list.map((c) => {
                const snap = counters(c);
                return (
                  <span key={c.id} role="cell" className="orgGameValue" style={{ textAlign: "center" }} title={seen(snap)}>
                    {counterText(snap.values[id], max)}
                  </span>
                );
              })}
            </div>
          ))}
          {shown.map((task) => (
            <div key={task.id} role="row">
              <span role="rowheader">{task.name}</span>
              {list.map((c) => {
                const on = done(task, c);
                return (
                  <span key={c.id} role="cell" style={{ display: "grid" }}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={`${task.name} · ${c.name}`}
                      className="orgCell"
                      onClick={() => toggle(task, c)}
                    >
                      {on && <CheckIcon aria-hidden="true" />}
                    </button>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="orgList">
          <div className="orgGameHead">
            <span>{t("organizer.fromGame")}</span>
            <span>{seen(mine)}</span>
          </div>
          {COUNTERS.map(([id, max, key, fallback, icon]) => (
            <div key={id} className="orgGameRow">
              <span className="orgGameName">
                <img src={icon} alt="" />
                {counterLabel(key, fallback)}
              </span>
              <span className="orgGameValue">{counterText(mine.values[id], max)}</span>
            </div>
          ))}
          <div className="orgSep" />

          {shown.map((task) => {
            const on = done(task, char);
            const [label, color] = PRIORITY[task.priority];
            return (
              <div key={task.id} className="orgRow">
                <button type="button" role="checkbox" aria-checked={on} className="orgTick" onClick={() => toggle(task, char)}>
                  <span className="orgBox">{on && <CheckIcon aria-hidden="true" />}</span>
                  <span style={{ flex: 1, color: on ? "var(--pm-t3)" : "var(--pm-t1)", textDecoration: on ? "line-through" : "none" }}>{task.name}</span>
                </button>
                <button
                  type="button"
                  className="orgBare"
                  style={{ fontSize: 11, color }}
                  aria-label={`${t("organizer.priority")}: ${t(label)}`}
                  onClick={() => cyclePriority(task)}
                >
                  {t(label)}
                </button>
                <button type="button" className="orgBare orgDel" aria-label={`${t("organizer.deleteTask")}: ${task.name}`} onClick={() => remove(task)}>
                  <TrashIcon aria-hidden="true" />
                </button>
              </div>
            );
          })}

          {draft === null ? (
            <button
              type="button"
              className="orgBare orgAdd"
              ref={(el) => {
                if (el && refocusAdd.current) el.focus();
                refocusAdd.current = false;
              }}
              onClick={() => setDraft("")}
            >
              <PlusIcon aria-hidden="true" />
              {t("organizer.addTask")}
            </button>
          ) : (
            <form
              className="orgAdd"
              onSubmit={(e) => {
                e.preventDefault();
                add(draft);
              }}
            >
              <PlusIcon aria-hidden="true" />
              <input
                autoFocus
                className="orgInput"
                value={draft}
                maxLength={TASK_NAME_MAX}
                aria-label={t("organizer.addTask")}
                placeholder={t("organizer.taskNamePh")}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  refocusAdd.current = true;
                  setDraft(null);
                }}
                onBlur={() => !draft.trim() && setDraft(null)}
              />
            </form>
          )}
        </div>
      )}
    </>
  );
}
