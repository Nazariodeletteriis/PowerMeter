import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import {
  ArrowSquareOutIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckIcon,
  ColumnsIcon,
  ExportIcon,
  ListNumbersIcon,
  LockSimpleIcon,
  ShareNetworkIcon,
  SwordIcon,
  TShirtIcon,
  WarningOctagonIcon,
  XIcon,
} from "@phosphor-icons/react";
import { fmt } from "../ui";
import { invoke } from "@tauri-apps/api/core";
import { usePoll } from "../usePoll";
import { Av, Chart, classColor, clock, fightParty, fightSeries, getFights, isBoss, pc, playerName, playersOf, REPORT_FIGHT_KEY, uploadedUrl, useFight, useRuns, type FightRecord, type FightRow, type FightSkill, type FightSummary, type GearItem, type Run, type Skill } from "./combat/parts";
import { SkillIcon } from "../skills";
import { ShareModal } from "./shared/ShareModal";
import { Modal } from "./system/Modal";
import { GameIcon, gd, gradeColor, useGd, useIcons } from "./world/db";
import type { PageProps } from "./types";
import { canOpen, useEntitlement } from "../entitlement";
import { Locked } from "../Locked";
import { ROTATION_TIER } from "../nav";
import FightReplay from "./combat/FightReplay";

// The latest boss fight (the latest PVE/PvP session is often a few seconds of trash); its attempts are the saved fights on the same boss, oldest first.
const TABS = ["overview", "skill", "tl", "rot", "taken", "heal", "deaths", "replay"] as const;
type Tab = (typeof TABS)[number];
const OVERVIEW_COLS = "30px minmax(160px,1fr) 90px minmax(200px,1.4fr) 70px 64px";
const SKILL_COLS = "minmax(220px,1.6fr) repeat(12,minmax(58px,1fr))";
// Sort keys; labels are combat.col.<key>, tooltips combat.tip.<key>.
const SKILL_HEAD: (keyof Skill)[] = ["n", "dmg", "pct", "hits", "crit", "min", "max", "avg", "back", "parry", "perfect", "double", "multi"];
// The record has hits, not casts: a hit of a skill more than CAST_GAP ms after its previous hit starts a new cast.
const CAST_GAP = 1500;
const MAX_CASTS = 60;
/** A drag shorter than this (seconds of fight) is a click: it clears the window. */
const MIN_WINDOW_S = 1;
/** First MAX_CASTS casts in [from, to] ms, in order; `j` is the skill's index in `raw`. */
const casts = (raw: FightSkill[], from: number, to: number) =>
  raw
    .flatMap((s, j) => [...s.hitTimestamps].sort((a, b) => a - b).filter((x, k, a) => !k || x - a[k - 1] > CAST_GAP).map((x) => ({ x, j })))
    .filter(({ x }) => x >= from && x <= to)
    .sort((a, b) => a.x - b.x)
    .slice(0, MAX_CASTS);

export default function Report(props: PageProps) {
  const { t, setHeader, onError } = props;
  const fights = usePoll(getFights, 10000);
  const [pick, setPick] = useState(() => {
    const id = sessionStorage.getItem(REPORT_FIGHT_KEY) ?? undefined;
    sessionStorage.removeItem(REPORT_FIGHT_KEY);
    return id;
  });
  const all = fights.data ?? [];
  const runs = useRuns(all);
  const cur = all.find((f) => f.id === pick) ?? all.find(isBoss) ?? all[0];
  // The fight on screen stays on screen: a newer boss arriving with the 10 s poll must not swap it (and reset the view).
  useEffect(() => {
    if (cur && cur.id !== pick) setPick(cur.id);
  }, [cur?.id, pick]);
  const run = cur && runs.get(cur.id);
  const attempts = cur ? all.filter((f) => f.bossName === cur.bossName).reverse() : [];
  const att = attempts.findIndex((f) => f.id === cur?.id);
  const rec = useFight(cur?.id, onError);
  const crumb = cur ? `${run ? `${run.dungeon} → ${t("combat.bossN", { n: run.bosses[cur.bossName] })} · ` : ""}${cur.bossName || "—"} → ${t("shell.attempt", { n: att + 1 })}` : undefined;
  useEffect(() => setHeader(cur ? { title: cur.bossName || "—", crumb } : {}), [setHeader, cur?.bossName, crumb]);

  if (fights.error)
    return (
      <section className="card cbState" style={{ maxWidth: 544 }} role="alert">
        <WarningOctagonIcon aria-hidden="true" style={{ color: "var(--pm-err)" }} />
        <div style={{ fontSize: 15 }}>{t("combat.states.errorTitle")}</div>
        <div className="cbStateText">{fights.error}</div>
      </section>
    );
  if (fights.data && !cur)
    return (
      <section className="card cbState" style={{ maxWidth: 544 }}>
        <SwordIcon aria-hidden="true" style={{ color: "var(--pm-t3)" }} />
        <div style={{ fontSize: 15 }}>{t("combat.noFights")}</div>
        <div className="cbStateText">{t("home.emptyText")}</div>
      </section>
    );
  if (!rec) return <div className="skeleton" style={{ height: 260 }} />;
  return <FightView key={rec.id} {...props} rec={rec} attempts={attempts} att={att} dungeonRun={run} onPick={setPick} />;
}

function FightView({ t, lang, run, go, onError, name, rec, attempts, att, dungeonRun, onPick }: PageProps & { rec: FightRecord; attempts: FightSummary[]; att: number; dungeonRun?: Run; onPick: (id: string) => void }) {
  const dur = rec.durationMs / 1000;
  const [cmp, setCmp] = useState<string | null>(null);
  const other = useFight(cmp ?? undefined, onError);
  const [sel, setSel] = useState<number>();
  const [tab, setTab] = useState<Tab>("overview");
  // `range` is the band drawn under the pointer (fractions of the fight), `win` the committed window the numbers follow:
  // they change once, on release, instead of on every pointer move.
  const [range, setRange] = useState<[number, number] | null>(null);
  const [win, setWin] = useState<[number, number] | null>(null);
  const drag = useRef<[number, number] | null>(null);
  const frame = useRef(0);
  const [sort, setSort] = useState<[keyof Skill, number]>(["dmg", -1]);
  const [share, setShare] = useState(false);
  const [inspect, setInspect] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);
  // Rotations lock with Party once a Player's trial ends (nav.ts): blurred, under the Locked card.
  const rotLocked = !canOpen(useEntitlement(), ROTATION_TIER);
  const lock = rotLocked && <LockSimpleIcon weight="fill" role="img" aria-label={t("subs.lockedSoon")} style={{ marginLeft: 4, color: "var(--pm-t3)" }} />;
  const gateRot = (node: ReactNode) => (rotLocked ? <Locked t={t} lang={lang} tier={ROTATION_TIER} go={go} onError={onError}>{node}</Locked> : node);
  // The run's bosses in boss order; each chip opens that boss's latest attempt in the run.
  const runBosses = dungeonRun ? [...new Set(dungeonRun.fights.map((f) => f.bossName))].sort((a, b) => dungeonRun.bosses[a] - dungeonRun.bosses[b]) : [];

  const full = useMemo(() => fightParty(rec, name), [rec, name]);
  const series = useMemo(() => fightSeries(full, rec.durationMs), [full, rec.durationMs]);
  // Stats below the chart follow the committed window; the whole fight when there is none.
  const t0 = win ? win[0] * dur : 0;
  const secs = win ? (win[1] - win[0]) * dur : dur;
  // Rows keep the whole fight's order, so a window never moves a row under the pointer.
  const party = useMemo(() => {
    if (!win) return full;
    const cut = new Map(fightParty(rec, name, [win[0] * dur, win[1] * dur]).map((r) => [r.key, r]));
    return full.map((r) => cut.get(r.key)!);
  }, [full, win, rec, name, dur]);
  // Bars are on the whole fight's scale, so a short window reads shorter.
  const dmgMax = Math.max(1, ...full.map((r) => r.dmg));
  const p = party.find((r) => r.key === sel) ?? party.find((r) => r.me) ?? party[0];
  const skills = p ? [...p.skills].sort((a, b) => (a[sort[0]]! > b[sort[0]]! ? 1 : -1) * sort[1]) : [];
  // Timelines below zoom to the window: its axis.
  const ticks = [0, 1, 2, 3, 4, 5].map((k) => clock(t0 + (k * secs) / 5));
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(rec.startTimeMs);
  const others = attempts.filter((_, k) => k !== att);
  const nOf = (id: string) => attempts.findIndex((f) => f.id === id) + 1;

  // Taken and healing have no timestamps: they are always the whole fight.
  const heals = new Map<number, { v: number; top: string; topV: number }>();
  for (const s of rec.details.healSkills ?? []) {
    const h = heals.get(s.actorId) ?? { v: 0, top: "", topV: 0 };
    heals.set(s.actorId, { v: h.v + s.dmg, ...(s.dmg > h.topV ? { top: s.name, topV: s.dmg } : { top: h.top, topV: h.topV }) });
  }
  const list = (k: "taken" | "heal") =>
    playersOf(rec)
      .map((a) => ({ id: a.actorId, ...(k === "taken" ? { a: playerName(a), b: `${t("combat.col.hits")} ${fmt(a.hitsReceived, lang)}`, v: a.damageReceived } : { a: playerName(a), b: heals.get(a.actorId)?.top ?? "", v: heals.get(a.actorId)?.v ?? 0 }) }))
      .filter((r) => r.v > 0)
      .sort((x, y) => y.v - x.v);

  // The same file Storico's Export writes (an array of fight records), so Storico → Upload → From file takes it.
  const exportJson = () => {
    const file = `powermeter-${(rec.bossName || "fight").toLowerCase().replace(/\W+/g, "-")}-attempt-${att + 1}.json`;
    run(() => invoke("save_to_downloads", { name: file, contents: JSON.stringify([rec], null, 2) }));
  };

  const pos = (e: MouseEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - b.left) / b.width));
  };
  // The band repaints once per frame while dragging; the window is committed on release.
  const endDrag = () => {
    const r = drag.current;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (!r) return;
    const w: [number, number] | null = Math.abs(r[1] - r[0]) * dur < MIN_WINDOW_S ? null : [Math.min(...r), Math.max(...r)];
    setRange(w);
    setWin(w);
  };
  const at = (f: number) => clock(f * dur);
  const outline = { height: 30, padding: "0 12px" };
  const noData = <div style={{ padding: "12px 8px", fontSize: 12, color: "var(--pm-t3)" }}>{t("combat.noData")}</div>;

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "-6px 0 10px", flexWrap: "wrap" }}>
        {[-1, 0, 1].map((d) => {
          if (!d)
            return (
              <span key={d} style={{ fontSize: 12, color: "var(--pm-t2)" }}>
                {t("combat.attemptOf", { total: attempts.length })
                  .split("{n}")
                  .flatMap((part, k) => (k ? [<b key={k} style={{ color: "var(--pm-t1)", fontWeight: 500 }}>{att + 1}</b>, part] : [part]))}
              </span>
            );
          const next = attempts[att + d];
          const label = t(d < 0 ? "combat.prevAttempt" : "combat.nextAttempt");
          return (
            <button
              key={d}
              type="button"
              className="btn"
              disabled={!next}
              title={label}
              aria-label={label}
              onClick={() => next && onPick(next.id)}
              style={{ width: 30, height: 30, padding: 0, ...(!next ? { color: "var(--pm-t3)", opacity: 0.45, cursor: "default" } : {}) }}
            >
              {d < 0 ? <CaretLeftIcon aria-hidden="true" /> : <CaretRightIcon aria-hidden="true" />}
            </button>
          );
        })}
        <span style={{ fontSize: 12, color: "var(--pm-t2)" }}>
          {t("combat.duration")}{" "}
          <span className="mono" style={{ color: "var(--pm-t1)" }}>
            {clock(dur)}
          </span>{" "}
          · {date}
        </span>
        <div style={{ flex: 1 }} />
        <button type="button" className="btn fill" style={outline} onClick={() => setShare(true)}>
          <ShareNetworkIcon aria-hidden="true" />
          {t("combat.share")}
        </button>
        {/* The selected player's rotation: its own tab. */}
        <button
          type="button"
          className="btn"
          style={outline}
          disabled={!p}
          onClick={() => {
            setTab("rot");
            tabsRef.current?.scrollIntoView({ block: "nearest" });
          }}
        >
          <ListNumbersIcon aria-hidden="true" />
          {t("combat.rotationBtn")}
          {lock}
        </button>
        {/* The selected player's gear, read from their spawn in game. */}
        <button type="button" className="btn" style={outline} disabled={!p?.actor.gear?.length} title={p?.actor.gear?.length ? undefined : t("combat.inspectNone")} onClick={() => setInspect(true)}>
          <TShirtIcon aria-hidden="true" />
          {t("combat.inspect")}
        </button>
        <button
          type="button"
          className="btn"
          style={outline}
          disabled={!others.length}
          aria-pressed={cmp != null}
          onClick={() => setCmp(cmp == null ? (attempts[att - 1] ?? attempts[att + 1]).id : null)}
        >
          <ColumnsIcon aria-hidden="true" />
          {t("combat.compare")}
        </button>
        <button type="button" className="btn" style={outline} onClick={exportJson}>
          <ExportIcon aria-hidden="true" />
          {t("combat.export")}
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "0 0 14px", flexWrap: "wrap" }}>
        {dungeonRun && (
          <div className="cbSeg" role="group" aria-label={dungeonRun.dungeon}>
            {runBosses.map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={b === rec.bossName}
                onClick={() => {
                  const last = dungeonRun.fights.filter((f) => f.bossName === b).pop();
                  if (last) onPick(last.id);
                }}
              >
                {t("combat.bossN", { n: dungeonRun.bosses[b] })} · {b}
              </button>
            ))}
          </div>
        )}
        {/* Who this report is about. */}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {full.map((q) => (
            <span key={q.key} title={q.cls} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: q.me ? "var(--pm-t1)" : "var(--pm-t2)" }}>
              <Av cls={q.cls} size={20} radius={5} font={8} />
              {q.n}
            </span>
          ))}
        </div>
      </div>

      {cmp != null && (
        <Compare t={t} lang={lang} a={full} aDur={dur} aN={att + 1} b={other && fightParty(other, name)} bDur={other ? other.durationMs / 1000 : 0} bId={cmp} bN={nOf(cmp)} options={others.map((f) => [f.id, t("shell.attempt", { n: nOf(f.id) })])} onPick={setCmp} />
      )}

      {tab !== "replay" && (
        <section className="card" style={{ padding: "14px 16px", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
            <h2 className="kicker">{t("combat.dpsOverTime")}</h2>
            <span style={{ fontSize: 11, color: "var(--pm-t3)" }}>{t("combat.dragHint")}</span>
            <div style={{ flex: 1 }} />
            {range && (
              <>
                {/* The record keeps hit times but not each hit's damage: a window counts its hits at the skill's average hit. */}
                {win && <span style={{ fontSize: 11, color: "var(--pm-t3)" }}>{t("combat.windowEstimate")}</span>}
                <span className="mono" style={{ fontSize: 12, color: "var(--pm-redt)" }}>
                  {t("combat.range", { a: at(Math.min(...range)), b: at(Math.max(...range)) })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRange(null);
                    setWin(null);
                  }}
                  style={{ height: 24, padding: "0 8px", borderRadius: 5, border: "1px solid var(--pm-line)", background: "transparent", color: "var(--pm-t2)", cursor: "pointer", fontSize: 11 }}
                >
                  {t("combat.clear")}
                </button>
              </>
            )}
          </div>
          <Chart
            lines={series}
            sel={p?.key ?? -1}
            label={t("combat.dpsOverTime")}
            style={{ cursor: "crosshair", userSelect: "none", touchAction: "none" }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              // Captured: the drag keeps going (and ends) even when the pointer leaves the chart.
              e.currentTarget.setPointerCapture(e.pointerId);
              const f = pos(e);
              drag.current = [f, f];
              setRange([f, f]);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              drag.current = [drag.current[0], pos(e)];
              frame.current ||= requestAnimationFrame(() => {
                frame.current = 0;
                if (drag.current) setRange(drag.current);
              });
            }}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            over={
              range && (
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: `${Math.min(...range) * 100}%`,
                    width: `${Math.abs(range[1] - range[0]) * 100}%`,
                    background: "var(--pm-tint)",
                    borderLeft: "1px solid var(--pm-red)",
                    borderRight: "1px solid var(--pm-red)",
                    pointerEvents: "none",
                  }}
                />
              )
            }
          />
          <div className="cbTicks" style={{ marginTop: 6 }}>
            {[0, 1, 2, 3, 4, 5].map((k) => clock((k * dur) / 5)).map((x, k) => (
              <span key={k}>{x}</span>
            ))}
          </div>
        </section>
      )}

      <div ref={tabsRef} className="cbTabs" role="tablist">
        {TABS.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {t(`combat.tab.${id}`)}
            {id === "rot" && lock}
          </button>
        ))}
      </div>

      {/* Who the tab is about: on every tab but the overview (whose rows are the picker), always in view. */}
      {tab !== "overview" && tab !== "replay" && p && (
        <div className="cbPicker" role="group" aria-label={t("combat.viewing")}>
          <span className="cbPickerLabel">{t("combat.viewing")}</span>
          {party.map((q) => {
            const on = q.key === p.key;
            return (
              <button key={q.key} type="button" aria-pressed={on} className={`cbPickerChip${on ? " on" : ""}${q.me ? " me" : ""}`} onClick={() => setSel(q.key)} style={{ "--cls": classColor(q.cls) } as CSSProperties}>
                <Av cls={q.cls} size={22} radius={5} font={8} bare />
                {q.n}
                {on && <CheckIcon aria-hidden="true" weight="bold" />}
              </button>
            );
          })}
        </div>
      )}

      {tab === "replay" && (
        <FightReplay record={rec} players={full} t={t} lang={lang}
          action={
            <button type="button" className="btn sm" title={t("combat.replay.openWindow")} aria-label={t("combat.replay.openWindow")}
              onClick={() => invoke("open_replay_window", { fightId: rec.id }).catch(onError)}>
              <ArrowSquareOutIcon aria-hidden="true" />
            </button>
          } />
      )}

      {tab === "overview" && (
        <div className="card" style={{ padding: "6px 8px", overflowX: "auto" }}>
          <div style={{ display: "grid", gridTemplateColumns: OVERVIEW_COLS, gap: 10, padding: "8px 10px", fontSize: 11, color: "var(--pm-t3)", borderBottom: "1px solid var(--pm-line)", minWidth: 720 }}>
            <span />
            <span>{t("combat.col.player")}</span>
            <span style={{ textAlign: "right" }}>DPS</span>
            <span>{t("combat.col.totalDmg")}</span>
            <span style={{ textAlign: "right" }}>%</span>
            <span style={{ textAlign: "right" }}>{t("combat.col.hits")}</span>
          </div>
          {!party.length && noData}
          {party.map((q) => (
            <button
              key={q.key}
              type="button"
              aria-pressed={q.key === p?.key}
              className="cbPlain cbHover"
              onClick={() => setSel(q.key)}
              style={
                {
                  "--bg": q.key === p?.key ? "var(--pm-s3)" : q.me ? "var(--pm-tint)" : "transparent",
                  boxShadow: q.key === p?.key ? "inset 3px 0 0 var(--pm-red)" : undefined,
                  display: "grid",
                  gridTemplateColumns: OVERVIEW_COLS,
                  gap: 10,
                  alignItems: "center",
                  minHeight: 40,
                  padding: "0 10px",
                  borderBottom: "1px solid var(--pm-line)",
                  minWidth: 720,
                } as CSSProperties
              }
            >
              <Av cls={q.cls} size={26} font={9} />
              <div>
                <span style={{ fontWeight: 500, color: q.me ? "var(--pm-t1)" : "var(--pm-t2)" }}>{q.n}</span>{" "}
                <span style={{ fontSize: 11, color: "var(--pm-t3)" }}>{q.cls}</span>
              </div>
              <span className="num" style={{ fontWeight: 500 }}>
                {fmt(q.dps, lang)}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div className="cbTrack" style={{ flex: 1, height: 14, borderRadius: 3, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${(q.dmg / dmgMax) * 100}%`, background: classColor(q.cls), opacity: 0.85 }} />
                </div>
                <span className="num" style={{ fontSize: 12, minWidth: 64, whiteSpace: "nowrap" }}>
                  {fmt(q.dmg, lang)}
                </span>
              </div>
              <span className="num" style={{ color: "var(--pm-t2)" }}>
                {pc(q.pct, lang)}
              </span>
              <span className="num" style={{ color: "var(--pm-t2)" }}>
                {q.hits}
              </span>
            </button>
          ))}
        </div>
      )}

      {tab === "skill" && p && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr)", gap: 12, marginBottom: 12 }}>
            <StatCard
              title={p.n}
              rows={[
                [t("combat.col.dmg"), fmt(p.dmg, lang)],
                [t("combat.col.hits"), fmt(p.hits, lang)],
                ...(win
                  ? []
                  : ([
                      [t("combat.tab.taken"), fmt(p.actor.damageReceived, lang)],
                      [t("combat.tab.heal"), fmt(heals.get(p.key)?.v ?? 0, lang)],
                    ] as [string, string][])),
              ]}
            />
            <StatCard
              title={rec.bossName || "—"}
              rows={[
                [t("combat.col.dmg"), fmt(party.reduce((x, r) => x + r.dmg, 0), lang)],
                [t("combat.col.hits"), fmt(party.reduce((x, r) => x + r.hits, 0), lang)],
                [t("combat.duration"), clock(secs)],
              ]}
            />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5,minmax(0,1fr))", gap: 8 }}>
              {p.rates.map(([l, v]) => (
                <div
                  key={l}
                  className="card"
                  style={{ padding: "10px 6px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 4 }}
                >
                  <span style={{ fontSize: 10, letterSpacing: ".1em", color: "var(--pm-t3)" }}>{l}</span>
                  <span className="mono" style={{ fontSize: 16 }}>
                    {pc(v, lang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="card" style={{ padding: "6px 8px", overflowX: "auto" }}>
            <h2 style={{ padding: "8px 10px", fontWeight: 500 }}>{t("combat.skillVs", { target: rec.bossName || "—" })}</h2>
            <div style={{ display: "grid", gridTemplateColumns: SKILL_COLS, gap: 8, padding: "6px 10px", borderBottom: "1px solid var(--pm-line)", minWidth: 1100 }}>
              {SKILL_HEAD.map((k) => {
                const on = sort[0] === k;
                return (
                  <button
                    key={k}
                    type="button"
                    className="cbSort"
                    title={t(`combat.tip.${k}`)}
                    aria-sort={on ? (sort[1] < 0 ? "descending" : "ascending") : undefined}
                    onClick={() => setSort([k, on ? -sort[1] : -1])}
                    style={{ color: on ? "var(--pm-redt)" : "var(--pm-t3)", textAlign: k === "n" ? "left" : "right" }}
                  >
                    {t(`combat.col.${k}`)}
                    {on ? (sort[1] < 0 ? " ↓" : " ↑") : ""}
                  </button>
                );
              })}
            </div>
            {!skills.length && noData}
            {skills.map((s) => (
              <SkillRow key={s.j} lang={lang} s={s} />
            ))}
          </div>
        </>
      )}

      {tab === "tl" && (
        <section className="card" style={{ padding: "14px 16px" }}>
          <h2 style={{ fontWeight: 500, marginBottom: 12 }}>{t("combat.tab.tl")}</h2>
          <Lanes rows={full.map((q) => ({ id: `${q.key}`, n: q.n, col: classColor(q.cls), ts: q.raw.flatMap((s) => s.hitTimestamps) }))} t0={t0} secs={secs} ticks={ticks} />
        </section>
      )}

      {tab === "rot" && p && gateRot(
        <section className="card" style={{ padding: "14px 16px" }}>
          <h2 style={{ fontWeight: 500, marginBottom: 12 }}>{t("combat.rotation", { name: p.n })}</h2>
          <div style={{ fontSize: 11, color: "var(--pm-t3)", marginBottom: 6 }}>{t("combat.castOrder", { n: MAX_CASTS })}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 18 }}>
            {casts(p.raw, t0 * 1000, (t0 + secs) * 1000).map(({ x, j }, k) => (
              <span
                key={k}
                title={`${clock(x / 1000)} ${p.skills[j].n}`}
                style={{ display: "flex", alignItems: "center", gap: 4, height: 26, padding: "0 6px 0 2px", borderRadius: 5, background: "var(--pm-s2)" }}
              >
                <span style={{ width: 22, height: 22, borderRadius: 4, background: "var(--pm-s3)", display: "grid", placeItems: "center", fontSize: 9, color: "var(--pm-t2)" }}>
                  <SkillIcon skill={p.skills[j].sk} name={p.skills[j].n} />
                </span>
                <span className="mono" style={{ fontSize: 10, color: "var(--pm-t3)" }}>
                  {clock(x / 1000)}
                </span>
              </span>
            ))}
          </div>
          <div style={{ fontSize: 11, color: "var(--pm-t3)", marginBottom: 6 }}>{t("combat.tab.tl")}</div>
          <Lanes rows={[...p.raw].sort((a, b) => b.dmg - a.dmg).slice(0, 7).map((s, j) => ({ id: `${j}`, n: s.name, col: classColor(p.cls), ts: s.hitTimestamps }))} t0={t0} secs={secs} ticks={ticks} />
        </section>
      )}

      {(tab === "taken" || tab === "heal") && (
        <>
          <div style={{ fontSize: 12, color: "var(--pm-t3)", marginBottom: 8 }}>
            {t(`combat.caption.${tab}`)}
            {tab === "heal" && ` · ${t("combat.healsNd")}`}
          </div>
          {!list(tab).length && noData}
          {list(tab).map(({ id, a, b, v }, _, rows) => (
            <div
              key={a}
              aria-current={id === p?.key || undefined}
              style={{
                boxShadow: id === p?.key ? "inset 3px 0 0 var(--pm-red)" : undefined,
                display: "grid",
                gridTemplateColumns: "220px minmax(0,1fr) 110px 110px",
                gap: 12,
                alignItems: "center",
                minHeight: 40,
                padding: "0 12px",
                background: id === p?.key ? "var(--pm-s3)" : "var(--pm-s1)",
                border: "1px solid var(--pm-line)",
                borderRadius: 8,
                marginBottom: 4,
              }}
            >
              <div>
                <div style={{ fontWeight: 500 }}>{a}</div>
                <div style={{ fontSize: 11, color: "var(--pm-t3)" }}>{b}</div>
              </div>
              <div className="cbTrack" style={{ height: 8, borderRadius: 4 }}>
                <div style={{ height: "100%", width: `${(v / rows[0].v) * 100}%`, background: "var(--pm-red)", borderRadius: 4 }} />
              </div>
              <span className="num">{fmt(v, lang)}</span>
              <span className="num" style={{ color: "var(--pm-t2)", fontSize: 12 }}>
                {fmt(v / Math.max(1, dur), lang)}
                {tab === "heal" ? " HPS" : "/s"}
              </span>
            </div>
          ))}
        </>
      )}

      {tab === "deaths" && (
        <>
          <div style={{ fontSize: 12, color: "var(--pm-t3)", marginBottom: 8 }}>{t("combat.caption.deaths")}</div>
          {!rec.deaths ? (
            <div style={{ padding: "12px 8px", fontSize: 12, color: "var(--pm-t3)" }}>{t("combat.deathsOld")}</div>
          ) : !rec.deaths.length ? (
            <div style={{ padding: "12px 8px", fontSize: 12, color: "var(--pm-t3)" }}>{t("combat.noDeaths")}</div>
          ) : (
            rec.deaths.map((d, k) => {
              const q = full.find((r) => r.key === d.actorId);
              const on = d.actorId === p?.key;
              return (
                <div
                  key={k}
                  aria-current={on || undefined}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "56px 200px minmax(0,1fr) 110px",
                    gap: 12,
                    alignItems: "center",
                    minHeight: 40,
                    padding: "0 12px",
                    background: on ? "var(--pm-s3)" : "var(--pm-s1)",
                    boxShadow: on ? "inset 3px 0 0 var(--pm-red)" : undefined,
                    border: "1px solid var(--pm-line)",
                    borderRadius: 8,
                    marginBottom: 4,
                  }}
                >
                  <span className="mono" style={{ color: "var(--pm-t2)" }}>{clock(d.atMs / 1000)}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    {q && <Av cls={q.cls} size={22} radius={5} font={8} bare />}
                    <span style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{q?.n ?? `#${d.actorId}`}</span>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.killer || t("combat.killerUnknown")}</div>
                    {d.skill && <div style={{ fontSize: 11, color: "var(--pm-t3)" }}>{d.skill}</div>}
                  </div>
                  <span className="num">{d.damage > 0 ? fmt(d.damage, lang) : "—"}</span>
                </div>
              );
            })
          )}
        </>
      )}

      {inspect && p?.actor.gear?.length ? <InspectModal t={t} name={p.n} gear={p.actor.gear} onClose={() => setInspect(false)} /> : null}

      {share && (
        <ShareModal
          t={t}
          lang={lang}
          kind="log"
          url={uploadedUrl(rec.id)}
          preview={[`${rec.bossName || "—"} · ${clock(dur)}`, ...full.slice(0, 3).map((q, k) => `${k + 1}. ${q.n} (${q.cls}) ${fmt(q.dps, lang)}`)]}
          onClose={() => setShare(false)}
          onError={onError}
        />
      )}
    </>
  );
}

// Spawn slot → combat.slot.<key>.
const GEAR_SLOT = ["", "weapon", "helmet", "pauldrons", "top", "pants", "gloves", "boots", "cape", "necklace", "earring", "earring"];

/** A player's worn items, names and icons from the Taiwan archive (unknown ids show the number). */
function InspectModal({ t, name, gear, onClose }: { t: PageProps["t"]; name: string; gear: GearItem[]; onClose: () => void }) {
  const ids = [...new Set(gear.map((g) => String(g.itemId)))].sort();
  const rows = useGd(() => gd.twGear(ids), ids.join("|")).data ?? [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const icons = useIcons(rows.map((r) => r.icon));
  return (
    <Modal
      width={420}
      onClose={onClose}
      title={(id) => (
        <div style={{ display: "flex", alignItems: "center" }}>
          <h2 id={id} style={{ fontSize: 17, fontWeight: 500, flex: 1 }}>
            {t("combat.gear", { name })}
          </h2>
          <button type="button" className="shareClose" onClick={onClose} title={t("window.close")} aria-label={t("window.close")}>
            <XIcon aria-hidden="true" />
          </button>
        </div>
      )}
    >
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {[...gear]
          .sort((a, b) => a.slot - b.slot)
          .map((g) => {
            const r = byId.get(String(g.itemId));
            return (
              <li key={g.slot} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <GameIcon url={r?.icon ? icons[r.icon] : undefined} grade={r?.grade} size={34} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 11, color: "var(--pm-t3)" }}>{GEAR_SLOT[g.slot] ? t(`combat.slot.${GEAR_SLOT[g.slot]}`) : g.slot}</span>
                  <span style={{ display: "block", color: r ? gradeColor(r.grade) : "var(--pm-t2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r?.name ?? g.itemId}</span>
                </span>
                {g.enchant > 0 && <span className="mono" style={{ color: "var(--pm-t1)" }}>+{g.enchant}</span>}
              </li>
            );
          })}
      </ul>
    </Modal>
  );
}

/**
 * This attempt (a) against another (b), whole fights: duration, party and per-player DPS, delta. Players match by their
 * real nickname; one whose name never arrived (shown by class) matches by actor id, never by the shared class name.
 */
function Compare({
  t,
  lang,
  a,
  aDur,
  aN,
  b,
  bDur,
  bId,
  bN,
  options,
  onPick,
}: {
  t: PageProps["t"];
  lang: string;
  a: FightRow[];
  aDur: number;
  aN: number;
  b?: FightRow[];
  bDur: number;
  bId: string;
  bN: number;
  options: [string, string][];
  onPick: (id: string) => void;
}) {
  const sum = (rs: FightRow[]) => rs.reduce((x, r) => x + r.dps, 0);
  const delta = (x: number, y?: number) => {
    if (!y) return <span style={{ color: "var(--pm-t3)" }}>—</span>;
    const d = ((x - y) / y) * 100;
    return <span style={{ color: Math.abs(d) < 0.05 ? "var(--pm-t3)" : d > 0 ? "#5FD99A" : "var(--pm-err)" }}>{`${d > 0 ? "+" : ""}${pc(d, lang)}`}</span>;
  };
  const rows: [string, string, string, ReactNode][] = b
    ? [
        [t("combat.duration"), clock(aDur), clock(bDur), <span style={{ color: "var(--pm-t2)" }}>{`${aDur >= bDur ? "+" : "-"}${clock(Math.abs(aDur - bDur))}`}</span>],
        [t("combat.partyDps"), fmt(sum(a), lang), fmt(sum(b), lang), delta(sum(a), sum(b))],
        ...a.map((r): [string, string, string, ReactNode] => {
          const named = r.actor.nickname && r.actor.nickname !== String(r.key);
          const o = b.find((q) => (named ? q.actor.nickname === r.actor.nickname : q.key === r.key));
          return [`${r.n}${r.me ? ` ${t("combat.you")}` : ""}`, fmt(r.dps, lang), o ? fmt(o.dps, lang) : "—", delta(r.dps, o?.dps)];
        }),
      ]
    : [];
  const cols = "minmax(160px,1fr) 110px 110px 90px";
  return (
    <section className="card" style={{ padding: "12px 16px", marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <h2 className="kicker">{t("combat.compare")}</h2>
        <select className="cbSelect" aria-label={t("combat.compareWith")} value={bId} onChange={(e) => onPick(e.target.value)}>
          {options.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: cols, gap: 10, padding: "6px 0", fontSize: 11, color: "var(--pm-t3)", borderBottom: "1px solid var(--pm-line)" }}>
        <span />
        <span style={{ textAlign: "right" }}>{t("shell.attempt", { n: aN })}</span>
        <span style={{ textAlign: "right" }}>{t("shell.attempt", { n: bN })}</span>
        <span style={{ textAlign: "right" }}>Δ</span>
      </div>
      {!b && <div className="skeleton" style={{ height: 30, margin: "4px 0" }} />}
      {rows.map(([l, x, y, d], k) => (
        <div key={k} style={{ display: "grid", gridTemplateColumns: cols, gap: 10, alignItems: "center", minHeight: 30, fontSize: 12, borderBottom: "1px solid var(--pm-line)" }}>
          <span style={{ color: "var(--pm-t2)" }}>{l}</span>
          <span className="num">{x}</span>
          <span className="num" style={{ color: "var(--pm-t2)" }}>
            {y}
          </span>
          <span className="num">{d}</span>
        </div>
      ))}
    </section>
  );
}

function StatCard({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section className="card" style={{ padding: 14 }}>
      <h2 className="kicker" style={{ marginBottom: 8 }}>
        {title}
      </h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 12px", fontSize: 12 }}>
        {rows.map(([l, v]) => (
          <div key={l} style={{ display: "contents" }}>
            <span style={{ color: "var(--pm-t2)" }}>{l}</span>
            <span className="num">{v}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function SkillRow({ s, lang }: { s: Skill; lang: string }) {
  const t2 = { color: "var(--pm-t2)" };
  return (
    <div
      className="cbHover"
      style={
        {
          "--bg": "transparent",
          display: "grid",
          gridTemplateColumns: SKILL_COLS,
          gap: 8,
          alignItems: "center",
          minHeight: 36,
          padding: "0 10px",
          borderBottom: "1px solid var(--pm-line)",
          fontFamily: "var(--pm-mono)",
          fontSize: 12,
          textAlign: "right",
          minWidth: 1100,
        } as CSSProperties
      }
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "Inter,sans-serif", fontSize: 13, textAlign: "left", minWidth: 0 }}>
        <span style={{ width: 22, height: 22, borderRadius: 4, background: "var(--pm-s3)", display: "grid", placeItems: "center", fontSize: 9, color: "var(--pm-t2)", flex: "none" }}>
          <SkillIcon skill={s.sk} name={s.n} />
        </span>
        <span style={{ color: "var(--pm-t1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.n}</span>
      </div>
      <span>{fmt(s.dmg, lang)}</span>
      <span style={t2}>{pc(s.pct, lang)}</span>
      <span>{s.hits}</span>
      <span>{pc(s.crit, lang)}</span>
      <span style={t2}>{fmt(s.min, lang)}</span>
      <span style={t2}>{fmt(s.max, lang)}</span>
      <span>{fmt(s.avg, lang)}</span>
      <span style={t2}>{pc(s.back, lang)}</span>
      <span style={t2}>{pc(s.parry, lang)}</span>
      <span style={t2}>{pc(s.perfect, lang)}</span>
      <span style={t2}>{pc(s.double, lang)}</span>
      <span style={t2}>{s.multi ? pc(s.multi, lang) : "—"}</span>
    </div>
  );
}

/** One lane per row: its hits on the [t0, t0 + secs] s axis, with the axis ticks below. */
function Lanes({ rows, t0, secs, ticks }: { rows: { id: string; n: string; col: string; ts: number[] }[]; t0: number; secs: number; ticks: string[] }) {
  return (
    <>
      {rows.map((r) => {
        // One mark per 0.1% of the axis: a hit per mark would be thousands of nodes on a long fight.
        const marks = [...new Set(r.ts.map((x) => x / 1000).filter((x) => x >= t0 && x <= t0 + secs).map((x) => (((x - t0) / secs) * 100).toFixed(1)))];
        return (
          <div key={r.id} style={{ display: "grid", gridTemplateColumns: "180px minmax(0,1fr)", gap: 12, alignItems: "center", height: 30, borderBottom: "1px solid var(--pm-line)" }}>
            <span style={{ fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.n}</span>
            <div style={{ position: "relative", height: 16 }}>
              {marks.map((x) => (
                <span key={x} style={{ position: "absolute", left: `${x}%`, top: 0, width: 3, height: 16, borderRadius: 1, background: r.col }} />
              ))}
            </div>
          </div>
        );
      })}
      <div style={{ display: "grid", gridTemplateColumns: "180px minmax(0,1fr)", gap: 12, marginTop: 6 }}>
        <span />
        <div className="cbTicks">
          {ticks.map((x, k) => (
            <span key={k}>{x}</span>
          ))}
        </div>
      </div>
    </>
  );
}
