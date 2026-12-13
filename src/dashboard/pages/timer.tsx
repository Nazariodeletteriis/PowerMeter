import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  CalendarBlankIcon,
  CastleTurretIcon,
  ConfettiIcon,
  GlobeHemisphereEastIcon,
  HourglassIcon,
  SkullIcon,
  SpeakerHighIcon,
} from "@phosphor-icons/react";
import { chime, LEAD_KEY, leadList, LEADS, MUTED_KEY, mutedNames, SOUND_KEY as SOUND, VOLUME_KEY } from "../chime";
import { Card, EmptyState } from "../ui";
import { getFights, type FightSummary } from "./combat/parts";
import { fieldBossRespawns, interval } from "./organizer/fieldbosses";
import { cadenceText, sourceText, upcomingWindows, useGameEvents, type EventWindow } from "./organizer/schedule";
import { clock, countdown, dayLabel, HOUR, useNow } from "./shugo/events";
import "./characters/characters.css";
import "./organizer/organizer.css";
import "./shugo/events.css";
import "./system/system.css";
import type { PageProps } from "./types";

// Windows in the list: everything in the next 24 hours, and at least the next one of each event
// (the weekly reset and twice-a-week bosses would drop out otherwise).
const HORIZON = 24 * HOUR;
const PER_EVENT = 26; // the hourly Shugo Festival: 24 windows plus the one running

/** Categories of the `events` table, in tab order. Unknown ones still show under "All". */
const CATS: { id: string; icon: ReactNode; tab: string; label: string; next: string }[] = [
  { id: "rift", icon: <HourglassIcon aria-hidden="true" />, tab: "events.timer.tabRift", label: "events.cat.rift", next: "events.rift.next" },
  { id: "event", icon: <ConfettiIcon aria-hidden="true" />, tab: "events.timer.tabEvent", label: "events.cat.event", next: "events.timer.nextEvent" },
  { id: "boss", icon: <SkullIcon aria-hidden="true" />, tab: "events.timer.tabBoss", label: "events.cat.boss", next: "events.timer.nextBoss" },
  { id: "siege", icon: <CastleTurretIcon aria-hidden="true" />, tab: "events.timer.tabSiege", label: "events.cat.siege", next: "events.timer.nextSiege" },
  { id: "reset", icon: <ArrowCounterClockwiseIcon aria-hidden="true" />, tab: "events.timer.tabReset", label: "events.cat.reset", next: "events.timer.nextReset" },
];
const TABS = ["all", ...CATS.map((c) => c.id)];
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Prototype pg.timer: next of each kind, alert settings, and every window of the archive's event rules. */
export default function Timer({ t, lang, settings, save, run, onError }: PageProps) {
  const now = useNow();
  const events = useGameEvents(onError, settings["pm.region"]);
  const [tab, setTab] = useState("all");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const sound = settings[SOUND] === "1";
  const leads = leadList(settings[LEAD_KEY]);
  const lead = leads[0]; // longest: the "soon" highlight starts with the first notice
  const muted = mutedNames(settings[MUTED_KEY]);
  // Field boss kills: the history saves finished boss fights every 30 s, so read it as often.
  const [fights, setFights] = useState<FightSummary[]>([]);
  useEffect(() => {
    const load = () => getFights().then(setFights, () => {});
    load();
    const id = setInterval(load, 30e3);
    return () => clearInterval(id);
  }, []);
  const respawns = fieldBossRespawns(fights, now);

  const rows = (events ?? [])
    .flatMap((e) => {
      const all = upcomingWindows(e, now, PER_EVENT);
      const near = all.filter((w) => w.start < now + HORIZON);
      return (near.length ? near : all.slice(0, 1)).map((w) => ({ e, w }));
    })
    .sort((a, b) => a.w.start - b.w.start || a.e.name.localeCompare(b.e.name));
  // "All" keeps an hourly event (the Shugo Festival) to its next window and to the ones that start with something
  // else (each rift opens with a festival): its 24 rows a day buried the rifts and bosses. Its own tab lists every one.
  const hourly = (r: (typeof rows)[number]) => r.e.cadence_json.kind === "minuteOfHour";
  const shown =
    tab === "all"
      ? rows.filter((r) => !hourly(r) || rows.find((x) => x.e === r.e) === r || rows.some((x) => !hourly(x) && x.w.start === r.w.start))
      : rows.filter((r) => r.e.category === tab);

  // The next window of each kind; events starting together (bosses at 21:30) share the card.
  const next = CATS.flatMap((cat) => {
    const first = rows.find((r) => r.e.category === cat.id);
    if (!first) return [];
    const names = rows.filter((r) => r.e.category === cat.id && r.w.start === first.w.start).map((r) => r.e.name);
    return [{ cat, ...first, names }];
  });

  const span = (w: EventWindow) => (w.end > w.start ? `${clock(w.start, lang)} - ${clock(w.end, lang)}` : clock(w.start, lang));
  const left = (w: EventWindow) => (w.active ? w.end : w.start) - now;
  const soon = (w: EventWindow) => !w.active && w.start - now <= lead * 60e3;
  const catOf = (id: string) => CATS.find((c) => c.id === id);
  // One notice chip per event name (an event can have several rules), in tab order then by name.
  const rank = (id: string) => {
    const i = CATS.findIndex((c) => c.id === id);
    return i < 0 ? CATS.length : i; // unknown categories last
  };
  const eventNames = [
    ...new Set(
      [...(events ?? [])].sort((a, b) => rank(a.category) - rank(b.category) || a.name.localeCompare(b.name)).map((e) => e.name),
    ),
  ];

  // Tabs pattern (WAI-ARIA APG): one tab stop, arrows move and select.
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.indexOf(tab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const id = TABS[(to + TABS.length) % TABS.length];
    setTab(id);
    tabRefs.current[id]?.focus();
  };

  if (events === undefined) return null;
  if (rows.length === 0)
    return (
      <Card title={t("events.timer.title")} style={{ maxWidth: 760 }}>
        <EmptyState icon={<CalendarBlankIcon aria-hidden="true" />} title={t("events.timer.emptyTitle")} text={t("events.timer.emptyText")} />
      </Card>
    );

  let lastDay = "";
  let lastStart = 0;
  return (
    <>
      <div className="evNextGrid">
        {next.map(({ cat, e, w, names }) => (
          <section key={cat.id} className="card evNext" data-cat={cat.id}>
            <h2 className="kicker evNextHead">
              {cat.icon}
              {w.active && cat.id === "rift" ? t("events.rift.running") : t(cat.next)}
            </h2>
            {w.active ? (
              <div className="evState" data-live="true">
                <span className="dot" aria-hidden="true" />
                {t("events.endsIn")}
              </div>
            ) : (
              <div className="evState">{t("events.startsIn")}</div>
            )}
            <div className="evNextCount" role="timer" data-soon={soon(w)}>
              {countdown(left(w), t)}
            </div>
            <div className="evNextName">
              {names[0]}
              {names.length > 1 && <span className="evMore"> +{names.length - 1}</span>}
            </div>
            <div className="evNextMeta">
              {[`${dayLabel(w.start, now, lang)} ${span(w)}`, e.location].filter(Boolean).join(" · ")}
            </div>
          </section>
        ))}
      </div>

      <div className="evGrid" style={{ marginTop: 12 }}>
        <section className="card evTl">
          <div className="orgTabs evTabs" role="tablist" aria-label={t("events.timer.filter")} onKeyDown={onTabKey}>
            {TABS.map((id) => (
              <button
                key={id}
                id={`evTab-${id}`}
                ref={(b) => {
                  tabRefs.current[id] = b;
                }}
                type="button"
                role="tab"
                className="orgTab"
                aria-selected={id === tab}
                aria-controls="evPanel"
                tabIndex={id === tab ? 0 : -1}
                onClick={() => setTab(id)}
              >
                {id === "all" ? t("events.timer.tabAll") : t(catOf(id)!.tab)}
              </button>
            ))}
          </div>
          <div id="evPanel" role="tabpanel" aria-labelledby={`evTab-${tab}`}>
            {shown.length === 0 ? (
              <p className="evNote" style={{ padding: "12px 0" }}>{t("events.timer.emptyTab")}</p>
            ) : (
              <ul className="evTlList">
                {shown.map(({ e, w }) => {
                  const day = dayLabel(w.start, now, lang);
                  const head = day !== lastDay && day;
                  lastDay = day;
                  const cat = catOf(e.category);
                  // Events starting together sit together: the time once, on the first of them.
                  const together = w.start === lastStart && !head;
                  lastStart = w.start;
                  return (
                    <li key={`${e.event_id}-${w.start}`}>
                      {head && <h3 className="evTlDay">{head}</h3>}
                      <div className="evTlRow" data-live={w.active} data-together={together || undefined}>
                        <span className="evTlTime">
                          {clock(w.start, lang)}
                          {w.end > w.start && <small>{clock(w.end, lang)}</small>}
                        </span>
                        <span className="evTlMain">
                          {/* Where the rule comes from, on hover: the row stays as the prototype's. */}
                          <span className="evTlName" title={sourceText(e, t, lang) || undefined}>
                            {e.name}
                            <span className="badge evCat" data-cat={e.category}>
                              {cat?.icon}
                              {cat ? t(cat.label) : e.category}
                            </span>
                          </span>
                          <small>{[cadenceText(e, now, t, lang), e.location].filter(Boolean).join(" · ")}</small>
                        </span>
                        <span className="evTlLeft" role="timer" data-soon={soon(w)}>
                          {w.active ? (
                            <span className="evState" data-live="true">
                              <span className="dot" aria-hidden="true" />
                              {t("events.endsIn")} {countdown(left(w), t)}
                            </span>
                          ) : (
                            countdown(left(w), t)
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {tab === "boss" && (
              <section className="evFb" aria-labelledby="evFbTitle">
                <h3 id="evFbTitle" className="evTlDay">{t("events.fb.title")}</h3>
                {respawns.length === 0 ? (
                  <p className="evNote">{t("events.fb.empty")}</p>
                ) : (
                  <ul className="evTlList">
                    {respawns.map((r) => {
                      const up = r.respawnAt <= now;
                      return (
                        <li key={r.code}>
                          <div className="evTlRow" data-live={up}>
                            <span className="evTlTime">{clock(r.respawnAt, lang)}</span>
                            <span className="evTlMain">
                              <span className="evTlName">{r.name}</span>
                              <small>
                                {[r.zone, t("events.fb.killed", { time: clock(r.killedAt, lang) }), t("events.fb.every", { d: interval(r.every, lang) })].join(" · ")}
                              </small>
                            </span>
                            <span className="evTlLeft" role="timer" data-soon={!up && r.respawnAt - now <= lead * 60e3}>
                              {up ? (
                                <span className="evState" data-live="true">
                                  <span className="dot" aria-hidden="true" />
                                  {t("events.fb.up")}
                                </span>
                              ) : (
                                countdown(r.respawnAt - now, t)
                              )}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="evNote" style={{ marginTop: 8 }}>{t("events.fb.hint")}</p>
              </section>
            )}
          </div>
        </section>

        <div className="evStack">
          <Card title={t("events.timer.alerts")}>
            <div className="evAlerts">
              <label className="evAlertRow">
                {t("events.timer.sound")}
                <button
                  type="button"
                  role="switch"
                  aria-checked={sound}
                  aria-label={t("events.timer.sound")}
                  className="switch"
                  onClick={() => run(() => save(SOUND, sound ? "0" : "1"))}
                >
                  <span />
                </button>
              </label>
              <div role="group" aria-labelledby="evLeadLabel">
                <div id="evLeadLabel" className="evAlertLabel">{t("events.timer.lead")}</div>
                <div className="evLeads">
                  {LEADS.map((n) => {
                    const on = leads.includes(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        className="chChip mono"
                        aria-pressed={on}
                        onClick={() => {
                          if (on && leads.length === 1) return; // at least one notice stays
                          run(() => save(LEAD_KEY, (on ? leads.filter((x) => x !== n) : [...leads, n]).join(",")));
                        }}
                      >
                        {t("events.timer.leadMin", { n })}
                      </button>
                    );
                  })}
                </div>
                <p className="evNote" style={{ marginTop: 6 }}>{t("events.timer.leadHint", { n: leads.join(", ") })}</p>
              </div>
              <div role="group" aria-labelledby="evMuteLabel">
                <div id="evMuteLabel" className="evAlertLabel">{t("events.timer.muteLabel")}</div>
                <div className="evLeads" style={{ flexWrap: "wrap" }}>
                  {eventNames.map((name) => {
                    const on = !muted.includes(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        className="chChip"
                        aria-pressed={on}
                        onClick={() => run(() => save(MUTED_KEY, JSON.stringify(on ? [...muted, name] : muted.filter((x) => x !== name))))}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
                <p className="evNote" style={{ marginTop: 6 }}>{t("events.timer.muteHint")}</p>
              </div>
              <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => chime(settings[VOLUME_KEY])}>
                <SpeakerHighIcon aria-hidden="true" />
                {t("events.timer.test")}
              </button>
            </div>
          </Card>
          <p className="evNote evZone">
            <GlobeHemisphereEastIcon aria-hidden="true" />
            {t("events.timer.zone", { zone: ZONE })}
          </p>
        </div>
      </div>
    </>
  );
}
