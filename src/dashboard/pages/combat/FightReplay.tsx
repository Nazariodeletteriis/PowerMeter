import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon, BombIcon, CrownIcon, EyeIcon, LightningIcon, PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon, SkullIcon,
} from "@phosphor-icons/react";
import type { T } from "../../i18n";
import { art, CLASSES, fmt } from "../../ui";
import { Av, Chart, classColor, clock, playerName, type FightRecord, type FightRow } from "./parts";
import {
  arenaBox, arenaFrame, arenaOf, boardArea, boardTiles, BUCKET_MS, bigHitsAt, bigHitThreshold, bossHpAt, bossMechsAt, bossTargetAt, laneAim, laneCastsAt, buildArenaTracks, buildFightReplay, floorGrid,
  castsAt, damageAt, damagePrefix, deadAt, debuffAt, headingAt, mechObject, mechSkill, mechSkills, objectAlpha, objectLook, objectsAt, phaseAt, playFrom,
  replayCountAt, replayDps, replayFeed, ringsAt, sectorsAt, shortName, skillName, SPEEDS, spotAt, STEP_MS, stripAt, sweepAt, wallAt, takenAt, takenFloatsAt, takenHits,
  stageR, takenMatrix, teamAt, trailAt, zoneAlpha, type ArenaTrack, type FeedItem, type ReplayEvent,
} from "./replay";
import ludra from "../../../assets/bosses/ludra.webp";

/** Boss portraits by NPC code (both Ludra difficulties share one). */
const PORTRAITS: Record<number, string> = { 2301038: ludra, 2301014: ludra };
const FEED_SIZE = 8;
/** localStorage: "1" shows every player's name over its pawn in the replay. */
const NAMES_KEY = "pm.replayNames";
/** Pawn radius, boss diamond half side, portrait radius and HP ring radius, in hundredths of the arena side. */
const PAWN_R = 2.1;
const BOSS_R = 2.6;
const TOKEN_R = 3.2;
const RING_R = 4;
/** Grid square (m): the arena is 40 to 160 m a side. */
const GRID_M = 5;
/** A hit's line from the player to the boss stays this long (replay ms). */
const HIT_MS = 400;
/** Floating numbers: big hits over the boss, damage taken over a player, and the ring a taken hit draws. */
const BIG_HIT_MS = 900;
const TAKEN_MS = 1100;
const TAKEN_RING_MS = 500;
/** Facing wedge in front of the boss: radius (hundredths of the arena side) and width (degrees). */
const FACING_R = 9;
const FACING_DEG = 50;
/** Ground marker radius when its skill has none in the table (m). */
const MARK_M = 3;
// Rahu's bomb passes to a player this close to its carrier (an estimate: drawn dashed).
const BOMB_REACH_M = 4;
/** Boss skills drawn around the boss along its facing while they are on their way to the hit. */
const FACING_SHAPES = ["cone", "line", "claw", "wings", "rays", "donut", "cross", "disc"];
/** A claw sweeps its arc in this long from its hit, from the boss's right to its left. */
const CLAW_SWEEP_MS = 250;
/** Hurricane rays: width (m). */
const RAY_M = 1;
// A laser wall's thickness along its way (m).
const WALL_M = 2;
/** Cast labels over the DPS chart: each as wide as this share of the chart, at most one per span. */
const LABEL_PCT = 9;

type View = "dps" | "health" | "build" | "taken";
const VIEWS: [View, string][] = [["dps", "combat.replay.viewDps"], ["health", "combat.replay.viewHealth"], ["build", "combat.replay.viewBuild"], ["taken", "combat.replay.viewTaken"]];

type Props = {
  record: FightRecord;
  players: FightRow[];
  t: T;
  lang: string;
  /** Own window: the replay fills it and the keys work anywhere in it. */
  detached?: boolean;
  /** Button in the boss frame (open in a window, full screen). */
  action?: ReactNode;
};

type Member = { id: number; name: string; cls?: string; points: { atMs: number; damage: number; measuredHits: number; hits: number; deaths: number }[]; arena?: ArenaTrack; total: number };

const pct = (part: number, whole: number) => `${(100 * part) / Math.max(1, whole)}%`;

/** Click or drag along an element to move the cursor there (pointer capture keeps the drag past its edges). */
function scrub(seek: (atMs: number) => void, durationMs: number) {
  const move = (event: PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width) seek(Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) * durationMs);
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      move(event);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => event.currentTarget.hasPointerCapture(event.pointerId) && move(event),
  };
}

export default function FightReplay({ record, players, t, lang, detached, action }: Props) {
  const replay = useMemo(() => buildFightReplay(record), [record]);
  const { durationMs, events } = replay;
  const [time, setTime] = useState(0);
  const position = useRef(0);
  /** Wall clock and replay position when playback (re)started: playback reads the cursor from them. */
  const origin = useRef({ at: 0, pos: 0 });
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState<number>();
  const [view, setView] = useState<View>("dps");
  // Every player's name over its pawn, kept from one replay to the next.
  const [labels, setLabels] = useState(() => localStorage.getItem(NAMES_KEY) === "1");
  const tabsId = useId();

  const { scene, mobCode, targetId } = record;
  const killedAt = record.killed ? record.durationMs : undefined;
  const tracks = useMemo(() => buildArenaTracks(record.track ?? [], record.deaths), [record.track, record.deaths]);
  // A boss with a known arena is framed on it, the arena in the middle; else on where the fight went.
  const box = useMemo(() => {
    const arena = arenaOf(mobCode);
    return arena ? arenaFrame(arena) : arenaBox(tracks, targetId, durationMs);
  }, [mobCode, tracks, targetId, durationMs]);
  const prefix = useMemo(() => damagePrefix(events), [events]);
  const threshold = useMemo(() => bigHitThreshold(events), [events]);
  const dps = useMemo(() => replayDps(events, durationMs), [events, durationMs]);
  const taken = useMemo(() => (scene?.taken ? takenHits(scene) : undefined), [scene]);
  const feed = useMemo(() => replayFeed(record, tracks, killedAt), [record, tracks, killedAt]);
  const party = useMemo(() => {
    const rows = new Map(players.map((row) => [row.key, row]));
    const names = new Map(record.actors.map((actor) => [actor.actorId, playerName(actor)]));
    const ids = new Set([...players.map((row) => row.key), ...replay.tracks.keys()]);
    if (targetId !== undefined) ids.delete(targetId);
    return [...ids].map((id): Member => {
      const points = replay.tracks.get(id) ?? [];
      return { id, name: rows.get(id)?.n ?? names.get(id) ?? "#" + id, cls: rows.get(id)?.cls, points, arena: tracks.find((track) => track.actorId === id), total: points[points.length - 1]?.damage ?? 0 };
    }).sort((a, b) => b.total - a.total || a.id - b.id);
  }, [players, record.actors, replay.tracks, tracks, targetId]);
  const playerIds = useMemo(() => new Set(players.map((row) => row.key)), [players]);
  const maxHp = record.details.maxHp ?? 0;

  useEffect(() => {
    if (!playing) return;
    origin.current = { at: performance.now(), pos: position.current };
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      const current = Math.min(durationMs, origin.current.pos + (now - origin.current.at) * speed);
      position.current = current;
      setTime(current);
      if (current >= durationMs) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
  }, [durationMs, playing, speed]);

  // A seek keeps playing from the new point.
  const seek = (atMs: number) => {
    const at = Math.min(durationMs, Math.max(0, atMs));
    position.current = at;
    origin.current = { at: performance.now(), pos: at };
    setTime(at);
  };
  const toggle = () => {
    if (playing) return setPlaying(false);
    seek(playFrom(position.current, durationMs));
    setPlaying(true);
  };

  // Space plays and pauses (buttons keep it), ←/→ move 1 s (Shift 5 s), Home/End jump to the ends.
  const onKey = (event: KeyboardEvent | ReactKeyboardEvent) => {
    const target = event.target as Element;
    if (target.closest?.("select, textarea, input:not([type=range])")) return;
    const step = event.shiftKey ? 5000 : 1000;
    if (event.key === " ") {
      if (event.repeat || target.closest?.("button")) return;
      toggle();
    } else if (event.key === "ArrowLeft") seek(position.current - step);
    else if (event.key === "ArrowRight") seek(position.current + step);
    else if (event.key === "Home") seek(0);
    else if (event.key === "End") seek(durationMs);
    else return;
    event.preventDefault();
  };
  const keys = useRef(onKey);
  useEffect(() => {
    keys.current = onKey;
  });
  // In its own window the keys work wherever the focus is.
  useEffect(() => {
    if (!detached) return;
    const key = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [detached]);

  if (!events.length) return <p className="card cbReplayEmpty">{t("combat.replay.noEvents")}</p>;

  // ---------- what the cursor shows ----------
  const hp = bossHpAt(scene?.bossHp, maxHp, damageAt(events, prefix, time), time, killedAt);
  const bossDead = killedAt !== undefined && time >= killedAt;
  const aim = bossTargetAt(scene?.casts, targetId, playerIds, time, killedAt);
  const aimed = party.find((row) => row.id === aim);
  const bossCasts = castsAt(scene?.casts, time).filter(([, caster]) => caster === targetId);
  const cast = bossCasts[bossCasts.length - 1];
  const castSkill = cast && mechSkill(mobCode, cast[2]);
  const takenNow = taken && takenAt(taken, time);
  const rows = party.map((row) => {
    const point = row.points[replayCountAt(row.points, time) - 1];
    return { ...row, damage: point?.hits && !point.measuredHits ? null : point?.damage ?? 0, deaths: point?.deaths ?? 0, dead: !!row.arena && deadAt(row.arena.dead, time) };
  }).sort((a, b) => (b.damage ?? 0) - (a.damage ?? 0) || a.id - b.id);
  const top = Math.max(1, ...rows.map((row) => row.damage ?? 0));
  const seen = replayCountAt(feed, time);
  const recent = feed.slice(Math.max(0, seen - FEED_SIZE), seen).reverse();
  const previous = feed[replayCountAt(feed, Math.ceil(time) - 1) - 1];
  const next = feed[seen];
  const elapsed = clock(time / 1000) + " / " + clock(durationMs / 1000);
  const portrait = mobCode === undefined ? undefined : PORTRAITS[mobCode];
  const names = new Map(party.map((row) => [row.id, row.name]));

  const frame = (
    <div className="cbBossFrame">
      {portrait ? <img className="cbBossPortrait" src={portrait} alt="" /> : <span className="cbBossPortrait cbBossNoPortrait" aria-hidden="true" />}
      <div className="cbBossMain">
        <div className="cbBossTitle">
          <strong>{record.bossName}</strong>
          {bossDead && <span className="cbBossTag"><CrownIcon aria-hidden="true" weight="fill" />{t("combat.replay.kill")}</span>}
        </div>
        <div className={`cbBossHp${hp.estimated ? " est" : ""}`} title={hp.estimated ? t("combat.replay.hpEstimatedTip") : undefined}>
          <span className="cbBossHpBar"><span style={{ transform: `scaleX(${hp.hp === null ? 0 : hp.hp / hp.max})` }} /></span>
          <span className="cbBossHpText mono">
            {hp.hp === null ? t("combat.replay.hpUnknown") : `${hp.estimated ? "≈ " : ""}${fmt(hp.hp, lang)} / ${fmt(hp.max, lang)} · ${((100 * hp.hp) / hp.max).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}
            {hp.estimated && <em>{t("combat.replay.hpEstimated")}</em>}
          </span>
        </div>
      </div>
      {/* Target and cast come from the boss's casts: fights saved without them show neither. */}
      {scene?.casts && (
        <>
          <div className="cbBossAim">
            <span className="cbBossLabel">{t("combat.replay.target")}</span>
            {aimed ? <span className="cbReplayWho">{aimed.cls && <Av cls={aimed.cls} size={18} bare />}{aimed.name}</span> : <span className="cbBossNone">{t("combat.replay.noTarget")}</span>}
          </div>
          {/* The cast block keeps its room when no cast is under way, so the frame does not jump. */}
          <div className={`cbBossCast${castSkill?.lethal ? " lethal" : ""}`} style={{ visibility: cast ? undefined : "hidden" }}>
            <span className="cbBossLabel">{t(castSkill?.lethal ? "mech.lethal" : "combat.replay.cast")}</span>
            <span className="cbBossCastName">{cast && (skillName(scene, mobCode, cast[2]) ?? "#" + cast[2])}</span>
            <span className="mono">{cast && (Math.max(0, cast[0] + cast[3] - time) / 1000).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " s"}</span>
            <span className="cbBossCastBar"><span style={{ transform: `scaleX(${cast ? Math.min(1, (time - cast[0]) / Math.max(1, cast[3])) : 0})` }} /></span>
          </div>
        </>
      )}
      {action}
    </div>
  );

  const transport = (
    <div className="cbReplayControls">
      <button type="button" className="btn fill" disabled={!durationMs} onClick={toggle} aria-keyshortcuts="Space">
        {playing ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
        {t(playing ? "combat.replay.pause" : "combat.replay.play")}
      </button>
      <button type="button" className="btn" aria-label={t("combat.replay.previous")} title={t("combat.replay.previous")} disabled={!previous} onClick={() => previous && seek(previous.atMs)}>
        <SkipBackIcon aria-hidden="true" />
      </button>
      <button type="button" className="btn" aria-label={t("combat.replay.next")} title={t("combat.replay.next")} disabled={!next} onClick={() => next && seek(next.atMs)}>
        <SkipForwardIcon aria-hidden="true" />
      </button>
      {/* The last step reaches past the end (the seek stops there), so the end is reachable whatever the length. */}
      <label className="cbReplayRange">
        <input type="range" min={0} max={Math.max(STEP_MS, Math.ceil(durationMs / STEP_MS) * STEP_MS)} step={STEP_MS} value={time} disabled={!durationMs} aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End"
          aria-label={t("combat.replay.position")} aria-valuetext={elapsed} onChange={(event) => seek(Number(event.target.value))} />
        <span className="mono">{elapsed}</span>
      </label>
      <div className="cbSeg" role="group" aria-label={t("combat.replay.speed")}>
        {SPEEDS.map((rate) => (
          <button key={rate} type="button" aria-pressed={rate === speed} onClick={() => setSpeed(rate)}>{rate.toLocaleString(lang)}×</button>
        ))}
      </div>
      {/* Its own window already names every pawn. */}
      {!detached && (
        <div className="cbSeg">
          <button type="button" aria-pressed={labels} onClick={() => {
            localStorage.setItem(NAMES_KEY, labels ? "0" : "1");
            setLabels(!labels);
          }}>{t("combat.replay.names")}</button>
        </div>
      )}
    </div>
  );

  const panel = (
    <section className="card cbReplaySection" aria-labelledby={tabsId + "party"}>
      <h2 className="kicker" id={tabsId + "party"}>{t("combat.replay.group")}</h2>
      <div className="cbReplayTable">
        <table className="cbParty">
          <thead>
            <tr>
              <th scope="col">{t("combat.col.player")}</th>
              <th scope="col">{t("combat.col.dmg")}</th>
              <th scope="col">{t("combat.replay.avgDps")}</th>
              <th scope="col">{t("combat.replay.taken")}</th>
              <th scope="col" title={t("combat.replay.playerHpTip")}>HP</th>
              <th scope="col" title={t("combat.tab.deaths")}><SkullIcon aria-label={t("combat.tab.deaths")} /></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const on = row.id === selected;
              return (
                // The whole row selects; the name's button is the keyboard path.
                <tr key={row.id} className={`${on ? "cbReplaySelected" : ""}${row.dead ? " cbPartyDead" : ""}`} onClick={() => setSelected(on ? undefined : row.id)}>
                  <th scope="row">
                    <button type="button" className="cbPartyWho" aria-pressed={on}>
                      <span className="cbReplayWho">
                        {row.cls && <Av cls={row.cls} size={20} bare />}
                        <span className="cbPartyName">{row.name}</span>
                        {row.dead && <SkullIcon className="cbPartySkull" weight="fill" aria-label={t("combat.replay.dead")} />}
                      </span>
                      <span className="cbPartyBar" aria-hidden="true">
                        <span style={{ transform: `scaleX(${(row.damage ?? 0) / top})`, background: row.cls ? classColor(row.cls) : undefined }} />
                      </span>
                    </button>
                  </th>
                  <td>{row.damage === null ? "—" : fmt(row.damage, lang)}</td>
                  <td>{row.damage === null || time === 0 ? "—" : fmt((row.damage * 1000) / time, lang)}</td>
                  <td>{takenNow ? fmt(takenNow.get(row.id) ?? 0, lang) : "—"}</td>
                  <td className="cbPartyNa">{t("combat.replay.na")}</td>
                  <td>{row.deaths}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );

  const feedCard = (
    <section className="card cbReplaySection" aria-labelledby={tabsId + "feed"}>
      <h2 className="kicker" id={tabsId + "feed"}>{t("combat.replay.events")}</h2>
      {recent.length === 0 ? <p className="cbReplayNote">{t("combat.replay.noEventsYet")}</p> : (
        <ol className="cbReplayEvents">
          {recent.map((item, index) => (
            <li key={seen - index}>
              <FeedRow item={item} names={names} bossName={record.bossName} lethal={item.kind === "cast" && !!mechSkill(mobCode, item.code)?.lethal} t={t} onSeek={seek} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );

  const views = (
    <section className="card cbReplaySection cbReplayViews">
      <div className="cbTabs" role="tablist" aria-label={t("combat.replay.views")}>
        {VIEWS.map(([id, key]) => (
          <button key={id} id={tabsId + id} type="button" role="tab" aria-selected={view === id} aria-controls={tabsId + "panel"} onClick={() => setView(id)}>{t(key)}</button>
        ))}
      </div>
      <div id={tabsId + "panel"} role="tabpanel" aria-labelledby={tabsId + view} className="cbReplayView">
        {view === "dps" && (
          <>
            <DpsView dps={dps} party={party} feed={feed} deaths={record.deaths} durationMs={durationMs} time={time} selected={selected} seek={seek} t={t} lang={lang} />
            {replay.estimates && <p className="cbReplayNote">{t("combat.replay.estimated")}</p>}
            {replay.incomplete && <p className="cbReplayNote">{t("combat.replay.incomplete")}</p>}
          </>
        )}
        {view === "health" && <HealthView record={record} events={events} prefix={prefix} party={party} durationMs={durationMs} killedAt={killedAt} time={time} seek={seek} t={t} />}
        {view === "build" && <BuildView record={record} member={party.find((row) => row.id === selected) ?? party[0]} t={t} lang={lang} />}
        {view === "taken" && <TakenView record={record} taken={taken} names={names} now={takenNow} t={t} lang={lang} />}
      </div>
    </section>
  );

  return (
    <div className={`cbReplayRoot${detached ? " detached" : ""}`} tabIndex={-1} onKeyDown={detached ? undefined : onKey}>
      <div className="cbReplay">
        <div className="cbReplayMain">
          <section className={`card cbReplayStage${box ? "" : " flat"}`} aria-label={t("combat.tab.replay")}>
            <div className="cbStageBody">
              {frame}
              {box ? (
                <FightArena record={record} party={party} tracks={tracks} box={box} time={time} selected={selected} events={events} durationMs={durationMs}
                  hp={hp} bossDead={bossDead} aim={aim} portrait={portrait} threshold={threshold} taken={taken} lang={lang}
                  onSelect={(id) => setSelected(id === selected ? undefined : id)} t={t} names={detached} labels={labels} />
              ) : null}
            </div>
          </section>
          {transport}
          {views}
        </div>
        <div className="cbReplaySide">
          {panel}
          {feedCard}
        </div>
      </div>
    </div>
  );
}

function FeedRow({ item, names, bossName, lethal, t, onSeek }: { item: FeedItem; names: Map<number, string>; bossName: string; lethal: boolean; t: T; onSeek: (atMs: number) => void }) {
  const [icon, title, note] =
    item.kind === "cast" ? [<LightningIcon weight="fill" />, item.name, lethal ? t("mech.lethal") : t("combat.replay.cast")]
    : item.kind === "death" ? [<SkullIcon weight="fill" />, names.get(item.actorId) ?? "#" + item.actorId, item.skill || t("combat.replay.death")]
    : item.kind === "return" ? [<ArrowCounterClockwiseIcon weight="bold" />, names.get(item.actorId) ?? "#" + item.actorId, t("combat.replay.return")]
    : [<CrownIcon weight="fill" />, bossName, t("combat.replay.kill")];
  return (
    <button type="button" className={`cbReplayEvent ${item.kind}${lethal ? " lethal" : ""}`} onClick={() => onSeek(item.atMs)}>
      <span className="cbFeedIcon" aria-hidden="true">{icon}</span>
      <span className="cbReplayEventText">
        <span>{title}</span>
        <small>{note}</small>
      </span>
      <span className="mono">{clock(item.atMs / 1000)}</span>
    </button>
  );
}

// ---------- views under the scene ----------
/** Party DPS stacked by player in class colours, the boss's named casts over it, deaths as red ticks. */
function DpsView({ dps, party, feed, deaths = [], durationMs, time, selected, seek, t, lang }: {
  dps: ReturnType<typeof replayDps>; party: Member[]; feed: FeedItem[]; deaths?: FightRecord["deaths"]; durationMs: number; time: number;
  selected?: number; seek: (atMs: number) => void; t: T; lang: string;
}) {
  const chart = useMemo(() => {
    const base = Array<number>(dps.count).fill(0);
    const x = (i: number) => Math.min(1000, (((i + 0.5) * BUCKET_MS) / Math.max(1, durationMs)) * 1000).toFixed(1);
    const layers = party.flatMap(({ id, cls }) => {
      const values = dps.byActor.get(id);
      if (!values) return [];
      const lo = base.slice();
      values.forEach((v, i) => (base[i] += v));
      return [{ id, cls, lo, hi: base.slice() }];
    });
    const peak = Math.max(1, ...base);
    const y = (v: number) => (200 - (v / (peak * 1.08)) * 200).toFixed(1);
    const areas = layers.map(({ id, cls, lo, hi }) => ({
      id,
      col: cls ? classColor(cls) : "var(--pm-grey)",
      d: "M" + hi.map((v, i) => `${x(i)},${y(v)}`).join("L") + "L" + lo.map((v, i) => `${x(i)},${y(v)}`).reverse().join("L") + "Z",
    }));
    // Named casts: a tick each, a label where the previous one leaves room.
    let last = -Infinity;
    const casts = feed.flatMap((item) => {
      if (item.kind !== "cast") return [];
      const at = (100 * item.atMs) / Math.max(1, durationMs);
      const label = at - last >= LABEL_PCT && at <= 100 - LABEL_PCT / 2;
      if (label) last = at;
      return [{ at, label, name: item.name }];
    });
    return { areas, peak, casts, deaths: [...new Set(deaths.map((death) => death.atMs))] };
  }, [dps, party, feed, deaths, durationMs]);

  return (
    <div className="cbDps">
      <div className="cbDpsCasts" aria-hidden="true">
        {chart.casts.map(({ at, label, name }, k) => (
          <span key={k} className={label ? "cbDpsCast" : "cbDpsCastTick"} style={{ left: at + "%" }} title={label ? undefined : name}>{label && name}</span>
        ))}
      </div>
      <Chart lines={[]} sel="" label={t("combat.dpsOverTime")} className="cbReplayChart" style={{ height: undefined }} {...scrub(seek, durationMs)}
        over={
          <>
            {chart.deaths.map((atMs) => <span key={atMs} aria-hidden="true" className="cbReplayDeathMark" style={{ left: pct(atMs, durationMs) }} />)}
            <span aria-hidden="true" className="cbReplayCursor" style={{ left: pct(time, durationMs) }} />
            <span className="cbDpsPeak mono">{fmt(chart.peak, lang)} DPS</span>
          </>
        }>
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="cbSvg" aria-hidden="true">
          {chart.areas.map(({ id, col, d }) => (
            <path key={id} d={d} className="cbDpsArea" style={{ "--c": col, opacity: selected === undefined || selected === id ? 0.9 : 0.25 } as CSSProperties} />
          ))}
        </svg>
      </Chart>
      <div className="cbTicks">
        {[0, 1, 2, 3, 4].map((index) => <span key={index}>{clock((durationMs * index) / 4000)}</span>)}
      </div>
    </div>
  );
}

/** The boss's HP in steps (read, or estimated from the party's damage) and each player's time alive and dead. */
function HealthView({ record, events, prefix, party, durationMs, killedAt, time, seek, t }: {
  record: FightRecord; events: ReplayEvent[]; prefix: number[]; party: Member[]; durationMs: number; killedAt?: number; time: number;
  seek: (atMs: number) => void; t: T;
}) {
  const boss = useMemo(() => {
    const max = record.details.maxHp ?? 0;
    const steps: { at: number; hp: number | null; est: boolean; max: number }[] = [];
    for (let at = 0; at <= durationMs + BUCKET_MS; at += BUCKET_MS) {
      const ms = Math.min(at, durationMs);
      const read = bossHpAt(record.scene?.bossHp, max, damageAt(events, prefix, ms), ms, killedAt);
      steps.push({ at: ms, hp: read.hp, est: read.estimated, max: read.max });
      if (ms === durationMs) break;
    }
    const top = Math.max(1, ...steps.map((step) => step.max));
    const x = (ms: number) => ((1000 * ms) / Math.max(1, durationMs)).toFixed(1);
    const y = (hp: number) => (100 - (hp / top) * 96).toFixed(1);
    // A path per run of known values; the unknown spans are drawn as gaps.
    let d = "";
    const gaps: [number, number][] = [];
    steps.forEach((step, i) => {
      const prev = steps[i - 1];
      if (step.hp === null) {
        if (!prev || prev.hp !== null) gaps.push([step.at, step.at]);
        gaps[gaps.length - 1][1] = steps[i + 1]?.at ?? durationMs;
        return;
      }
      d += !prev || prev.hp === null ? `M${x(step.at)},${y(step.hp)}` : `H${x(step.at)}V${y(step.hp)}`;
    });
    return { d, gaps, estimated: steps.some((step) => step.est), known: steps.some((step) => step.hp !== null) };
  }, [record, events, prefix, durationMs, killedAt]);
  const lane = scrub(seek, durationMs);
  const cursor = <span aria-hidden="true" className="cbReplayCursor" style={{ left: pct(time, durationMs) }} />;

  return (
    <div className="cbHealth">
      <div className="cbHealthLabel">
        <strong>{t("combat.replay.bossHp")}</strong>
        {boss.estimated && <em title={t("combat.replay.hpEstimatedTip")}>{t("combat.replay.hpEstimated")}</em>}
      </div>
      <div className="cbHealthLane boss" {...lane}>
        {boss.known ? (
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="cbSvg" role="img" aria-label={t("combat.replay.bossHp")}>
            <path d={boss.d} className={`cbHealthHp${boss.estimated ? " est" : ""}`} />
          </svg>
        ) : <span className="cbHealthNa">{t("combat.replay.hpUnknown")}</span>}
        {boss.known && boss.gaps.map(([from, to]) => (
          <span key={from} className="cbHealthGap" style={{ left: pct(from, durationMs), width: pct(to - from, durationMs) }} title={t("combat.replay.hpUnknown")} />
        ))}
        {cursor}
      </div>
      {party.map((row) => {
        const spans = row.arena?.dead ?? (record.deaths ?? []).filter((death) => death.actorId === row.id).map(({ atMs }) => ({ atMs, until: atMs }));
        return (
          <div key={row.id} className="cbHealthRow">
            <span className="cbHealthLabel cbReplayWho">{row.cls && <Av cls={row.cls} size={16} bare />}{row.name}</span>
            <div className="cbHealthLane" {...lane} style={{ "--c": row.cls ? classColor(row.cls) : "var(--pm-grey)" } as CSSProperties}
              role="img" aria-label={`${row.name}: ${spans.length} × ${t("combat.replay.dead")}`}>
              {spans.map(({ atMs, until }, k) => {
                const end = Math.min(durationMs, Number.isFinite(until) ? until : durationMs);
                return <span key={k} className="cbHealthDead" style={{ left: pct(atMs, durationMs), width: `max(3px, ${pct(end - atMs, durationMs)})` }}
                  title={`${t("combat.replay.dead")} ${clock(atMs / 1000)} - ${clock(end / 1000)}`} />;
              })}
              {cursor}
            </div>
          </div>
        );
      })}
      <p className="cbReplayNote cbHealthKey">
        <span className="cbHealthSwatch" aria-hidden="true" />{t("combat.replay.alive")}
        <span className="cbHealthSwatch dead" aria-hidden="true" />{t("combat.replay.dead")}
      </p>
    </div>
  );
}

/** One player's skills over the whole fight: damage, share and hits. */
function BuildView({ record, member, t, lang }: { record: FightRecord; member?: Member; t: T; lang: string }) {
  const skills = useMemo(() => record.details.skills.filter((skill) => skill.actorId === member?.id).sort((a, b) => b.dmg - a.dmg), [record.details.skills, member?.id]);
  if (!member) return <p className="cbReplayNote">{t("combat.replay.noEvents")}</p>;
  const total = skills.reduce((sum, skill) => sum + skill.dmg, 0);
  return (
    <div className="cbReplayTable">
      <p className="cbReplayNote cbBuildHead">
        <span className="cbReplayWho">{member.cls && <Av cls={member.cls} size={20} bare />}<strong>{t("combat.replay.buildOf", { name: member.name })}</strong></span>
        <span>{t("combat.replay.buildHint")}</span>
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">{t("combat.col.n")}</th>
            <th scope="col">{t("combat.col.dmg")}</th>
            <th scope="col">{t("combat.col.pct")}</th>
            <th scope="col">{t("combat.col.hits")}</th>
          </tr>
        </thead>
        <tbody>
          {skills.map((skill, k) => (
            <tr key={k}>
              <th scope="row">{skill.name}</th>
              <td>{fmt(skill.dmg, lang)}</td>
              <td>{((100 * skill.dmg) / Math.max(1, total)).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</td>
              <td>{skill.time}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Damage taken per player and boss skill over the whole fight; the totals come first so they never scroll away. */
function TakenView({ record, taken, names, now, t, lang }: {
  record: FightRecord; taken?: ReturnType<typeof takenHits>; names: Map<number, string>; now?: Map<number, number>; t: T; lang: string;
}) {
  const matrix = useMemo(() => taken && takenMatrix(taken, (code) => skillName(record.scene, record.mobCode, code) ?? "#" + code, record.deaths),
    [taken, record.scene, record.mobCode, record.deaths]);
  if (!matrix) return <p className="cbReplayNote">{t("combat.replay.takenOld")}</p>;
  return (
    <div className="cbReplayTable">
      <table className="cbTaken">
        <thead>
          <tr>
            <th scope="col">{t("combat.col.player")}</th>
            <th scope="col">{t("combat.replay.total")}</th>
            <th scope="col">{t("combat.replay.atCursor")}</th>
            {matrix.columns.map((name) => <th key={name ?? ""} scope="col" title={name ?? undefined}>{name ?? t("combat.replay.others")}</th>)}
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map(([id, row]) => (
            <tr key={id}>
              <th scope="row">{names.get(id) ?? "#" + id}</th>
              <td>{fmt(row.total, lang)}</td>
              <td>{fmt(now?.get(id) ?? 0, lang)}</td>
              {row.cells.map((damage, k) => (
                <td key={k} title={t("combat.replay.hits", { n: row.counts[k] })}>
                  {row.fatal.has(k) && <SkullIcon className="cbTakenFatal" weight="fill" aria-label={t("combat.replay.fatal")} />}
                  {damage ? fmt(damage, lang) : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- the scene ----------
/** Sector from the origin, from `a0` to `a1` degrees off +x (clockwise on screen, a0 < a1); a full turn is a disc. */
const sector = (r: number, a0: number, a1: number) => {
  if (a1 - a0 >= 360) return `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const [p, q] = [a0, a1].map((a) => (a * Math.PI) / 180);
  return `M0 0L${r * Math.cos(p)} ${r * Math.sin(p)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${r * Math.cos(q)} ${r * Math.sin(q)}Z`;
};
/** Wedge along +x, `deg` wide. */
const wedge = (r: number, deg: number) => sector(r, -deg / 2, deg / 2);
/** Arc of `frac` of a turn, clockwise from the top. */
const arc = (r: number, frac: number) => {
  if (frac >= 0.9999) return `M0 ${-r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`;
  const a = frac * 2 * Math.PI;
  return `M0 ${-r}A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${r * Math.sin(a)} ${-r * Math.cos(a)}`;
};

/**
 * Top view of the fight at `time`: players by class with a short trail, the boss as its portrait (or a diamond) ringed
 * by its HP and notched where it faces, the dead grey with a skull. Actors that are neither a party member nor the boss
 * are left out. Everything is drawn from the cursor, with no clock of its own: a seek and playback give the same frame.
 * Boss fights with a scene add, under the pawns, where the boss faces, its skills on their way to the hit, ground markers
 * and mechanic objects; over the floor a line from each player to the boss on a hit, and the Colours team on the pawn.
 */
function FightArena({ record, party, tracks, box, time, selected, onSelect, t, names, labels, events, durationMs, hp, bossDead, aim, portrait, threshold, taken, lang }: {
  record: FightRecord;
  party: Member[];
  tracks: ArenaTrack[];
  box: NonNullable<ReturnType<typeof arenaBox>>;
  time: number;
  selected?: number;
  onSelect: (actorId: number) => void;
  t: T;
  /** Every player's name over its pawn (own window), not only the selected one's. */
  names?: boolean;
  /** Every player's name, shortened, over its pawn; no skill under it. */
  labels?: boolean;
  /** Every player's hits and deaths, in time order. */
  events: ReplayEvent[];
  durationMs: number;
  hp: ReturnType<typeof bossHpAt>;
  bossDead: boolean;
  aim?: number;
  portrait?: string;
  threshold: number;
  taken?: ReturnType<typeof takenHits>;
  lang: string;
}) {
  const clipId = useId();
  const pawns = useMemo(() => {
    const members = new Map(party.map((row) => [row.id, row]));
    return tracks.flatMap((track) => {
      if (track.actorId === record.targetId) return [{ track, boss: true, name: record.bossName, cls: undefined as string | undefined }];
      const row = members.get(track.actorId);
      return row ? [{ track, boss: false, name: row.name, cls: row.cls }] : [];
    }).sort((a, b) => Number(b.boss) - Number(a.boss) || Number(a.track.actorId === selected) - Number(b.track.actorId === selected));
  }, [tracks, party, record.targetId, record.bossName, selected]);
  const { scene, mobCode, targetId } = record;
  // Floor grids (Bingo) on their square in the arena's middle: the tiles the game placed, or for a fight saved without
  // them the safe tile from where the living gather; kept until the next phase.
  const boards = useMemo(() => {
    const arena = arenaOf(mobCode);
    const casts = (scene?.casts ?? []).filter(([, caster]) => caster === targetId);
    const players = tracks.filter((track) => party.some((row) => row.id === track.actorId));
    return arena ? casts.flatMap(([ms, , code]) => {
      const skill = mechSkill(mobCode, code);
      if (skill?.shape !== "grid" || !skill.tiles) return [];
      const impact = ms + skill.impactMs;
      const next = casts.find(([at]) => at > impact)?.[0] ?? durationMs;
      const area = boardArea(arena, skill);
      return [{ ms, skill, impact, area, tiles: boardTiles(scene, skill, area, ms, impact, (id, at) => {
        const track = tracks.find((row) => row.actorId === id);
        return track && spotAt(track.spots, at);
      }),
        ...floorGrid(players, tracks.find((track) => track.actorId === targetId), area, skill.tiles, ms, impact, next) }];
    }) : [];
  }, [scene, mobCode, targetId, tracks, party, durationMs]);
  // The boss's arena when the table has it: the floor, the void around it (a fall), and what clips the ground shapes.
  const arena = arenaOf(mobCode);
  const half = arena && (arena.side * 5000) / box.side;
  const floor = arena && half ? { x: ((arena.x - box.x) / box.side) * 100 - half, y: ((arena.y - box.y) / box.side) * 100 - half, side: 2 * half } : { x: 0, y: 0, side: 100 };
  const lines = [];
  const gridCm = GRID_M * 100;
  const [gx, gy, gs] = arena ? [arena.x - arena.side * 50, arena.y - arena.side * 50, arena.side * 100] : [box.x, box.y, box.side];
  for (let at = Math.ceil(gx / gridCm) * gridCm; at < gx + gs; at += gridCm) lines.push(["x", (at - box.x) / box.side * 100] as const);
  for (let at = Math.ceil(gy / gridCm) * gridCm; at < gy + gs; at += gridCm) lines.push(["y", (at - box.y) / box.side * 100] as const);
  // World (cm) → arena (hundredths of its side), kept inside the edge.
  const place = (x: number, y: number, r: number) => [
    Math.min(100 - r, Math.max(r, (x - box.x) / box.side * 100)),
    Math.min(100 - r, Math.max(r, (y - box.y) / box.side * 100)),
  ];
  // Ground shapes keep their true place and size (not kept inside the edge); the floor clips them.
  const ground = (x: number, y: number) => `translate(${(x - box.x) / box.side * 100} ${(y - box.y) / box.side * 100})`;
  const metres = (m: number) => m * 10000 / box.side;
  // Orange warns until the strike lands, red from then on; grey-blue dashed where the size is an estimate.
  const danger = (hit: boolean, uncertain?: boolean) => `cbArenaDanger${hit ? " hit" : ""}${uncertain ? " uncertain" : ""}`;

  const placed = pawns.map((pawn) => {
    const r = pawn.boss ? RING_R : PAWN_R;
    const { x, y } = spotAt(pawn.track.spots, time);
    const [left, top] = place(x, y, r);
    const trail = trailAt(pawn.track.spots, time).map((spot) => place(spot.x, spot.y, r));
    return { ...pawn, left, top, trail, dead: pawn.boss ? bossDead : deadAt(pawn.track.dead, time) };
  });
  const boss = placed.find((pawn) => pawn.boss);
  const target = placed.find((pawn) => pawn.track.actorId === aim && !pawn.dead);
  const heading = headingAt(scene?.headings, time);
  const mechs = bossMechsAt(scene?.casts, targetId, mobCode, time);
  const lanes = laneCastsAt(scene, mobCode, time);
  const bossTrack = tracks.find((track) => track.actorId === targetId);
  // A boss skill's area shows from its announced cast to its hit, around the boss along where it faces now, then fades.
  // One that places objects gives way to them when the first arrives (zikel's breath, then its lines).
  const facingAreas = boss && heading !== undefined ? mechs.filter(({ ms, skill }) => FACING_SHAPES.includes(skill.shape)
    && !(scene?.objects ?? []).some(([from, , code]) => from >= ms && from <= time && skill.objects?.includes(code) && !skill.hidden?.includes(code))) : [];
  // The round arena (the floor outside the circle is lethal) while its phase runs, and the floor grid with its countdown.
  const round = mechSkills(mobCode).find((skill) => skill.shape === "round");
  const phase = round && phaseAt(scene?.casts, targetId, round, time);
  const board = boards.find(({ ms, until }) => ms <= time && time < until);
  // The grid's square shares the arena's middle: side and corner in arena units, and a tile's side (`cell`).
  const bs = board ? metres(board.area.side) : 0;
  const [bx, by, cell] = [floor.x + (floor.side - bs) / 2, floor.y + (floor.side - bs) / 2, bs / (board?.skill.tiles ?? 1)];
  const eyes = new Set(mechs.filter(({ ms, skill }) => skill.id === "eye" && time < ms + skill.impactMs).map(({ target }) => target));
  const marks = (scene?.marks ?? []).flatMap(([ms, code, x, y, hitMs]) => {
    const alpha = zoneAlpha(ms, ms + hitMs, time);
    return alpha ? [{ ms, code, x, y, alpha, hit: time >= ms + hitMs }] : [];
  });
  // The last hit of each player in the last HIT_MS: one line each, however fast they hit.
  const hits = new Map<number, ReplayEvent>();
  for (const event of events.slice(replayCountAt(events, time - HIT_MS), replayCountAt(events, time))) if (event.kind === "hit") hits.set(event.actorId, event);
  const bigHits = boss && !bossDead ? bigHitsAt(events, time, threshold, BIG_HIT_MS) : [];
  // Damage taken in the last TAKEN_MS: the newest two per player float over the pawn.
  const hurt = takenFloatsAt(taken ?? [], time, TAKEN_MS);
  const classOf = new Map(party.map((row) => [row.id, row.cls]));
  const hpFrac = hp.hp === null ? 0 : hp.hp / hp.max;

  return (
    <div className="cbArena">
      <svg viewBox="0 0 100 100" className="cbArenaMap" role="img" aria-label={`${t("combat.replay.arena")} ${clock(time / 1000)}`}>
        {arena && <rect className="cbArenaVoid" width={100} height={100} rx={1} />}
        <rect className="cbArenaFloor" x={floor.x} y={floor.y} width={floor.side} height={floor.side} rx={arena ? 0 : 1} />
        {lines.map(([axis, at]) => axis === "x"
          ? <line key={"x" + at} className="cbArenaGrid" x1={at} x2={at} y1={floor.y} y2={floor.y + floor.side} />
          : <line key={"y" + at} className="cbArenaGrid" y1={at} y2={at} x1={floor.x} x2={floor.x + floor.side} />)}
        {scene && (
          <svg width={100} height={100} aria-hidden="true">
            {/* Ground shapes stop at the arena's edge. */}
            <clipPath id={clipId + "floor"}><rect x={floor.x} y={floor.y} width={floor.side} height={floor.side} /></clipPath>
            <g clipPath={`url(#${clipId}floor)`}>
              {phase && round?.r && (
                <path className="cbArenaDanger hit" fillRule="evenodd" opacity={phase.alpha}
                  d={`M${floor.x} ${floor.y}h${floor.side}v${floor.side}h${-floor.side}Z` + `M${floor.x + floor.side / 2 - metres(round.r)} ${floor.y + floor.side / 2}a${metres(round.r)} ${metres(round.r)} 0 1 0 ${2 * metres(round.r)} 0a${metres(round.r)} ${metres(round.r)} 0 1 0 ${-2 * metres(round.r)} 0Z`} />
              )}
              {/* The game's tiles: covered until a bolt lands on one (or the hit), then red or the safe one in blue. Without
                  them, the safe tile from where the living gathered. */}
              {board && (board.tiles.length ? board.tiles : board.safe && time >= board.safe.from ? [{ ...board.safe, safe: true, revealAt: board.safe.from }] : [])
                .map(({ tile: [c, r], safe, revealAt }) => {
                  const shown = time >= revealAt;
                  return (
                    <g key={`c${c}-${r}`} transform={`translate(${bx + c * cell} ${by + r * cell})`}>
                      <rect className={!shown ? "cbArenaDanger uncertain" : safe ? "cbArenaSafe" : "cbArenaDanger hit"} width={cell} height={cell} />
                      {shown && safe && <text className="cbArenaName" x={cell / 2} y={cell / 2} dy="0.35em">OK</text>}
                    </g>
                  );
                })}
              {board && Array.from({ length: board.skill.tiles! + 1 }, (_, k) => {
                const at = k * cell;
                const alpha = time < board.impact ? zoneAlpha(board.ms, board.impact, time) : 1;
                return (
                  <g key={"g" + k} className="cbArenaBoard" opacity={alpha}>
                    <line x1={bx + at} x2={bx + at} y1={by} y2={by + bs} />
                    <line y1={by + at} y2={by + at} x1={bx} x2={bx + bs} />
                  </g>
                );
              })}
              {marks.map(({ ms, code, x, y, alpha, hit }, index) => {
                const skill = mechSkill(mobCode, code);
                return <circle key={`m${ms}-${index}`} className={danger(hit, skill?.uncertain)} transform={ground(x, y)} r={metres(skill?.r ?? MARK_M)} opacity={alpha} />;
              })}
              {objectsAt(scene.objects, time).map((object, index) => {
                const [from, , code, x, y, deg] = object;
                const skill = mechObject(mobCode, code);
                const look = skill && objectLook(scene.objects ?? [], object, skill);
                if (look === "hidden") return null;
                // Struck from the end of its showing, or its line's hit; without either, red when it kills.
                const hitAt = skill?.showMs ? from + skill.showMs - 600 : skill?.hitMs !== undefined ? from + skill.hitMs : undefined;
                // Still on the ground after its strike's flash: a lasting area, purple as the bomb's puddles.
                const lasting = hitAt !== undefined && time >= hitAt + 600 ? " pool" : "";
                const className = look ? `cbArenaOrb ${look}` : danger(hitAt === undefined ? !!skill?.lethal : time >= hitAt, skill?.uncertain) + lasting;
                const key = `o${from}-${index}`;
                // A line that strikes, then turns into the only shelter while the floor on both sides of it strikes.
                if (skill?.shape === "line" && skill.w && skill.hitMs && skill.outsideMs) {
                  const { lane, outside } = stripAt(skill, from, time);
                  const w = metres(skill.w);
                  return (
                    <g key={key} transform={`${ground(x, y)} rotate(${deg})`}>
                      {outside > 0 && (
                        <g opacity={outside}>
                          <rect className={danger(time >= from + skill.outsideMs)} x={-200} y={-200} width={400} height={200 - w / 2} />
                          <rect className={danger(time >= from + skill.outsideMs)} x={-200} y={w / 2} width={400} height={200 - w / 2} />
                          <rect className="cbArenaShelter" x={-200} y={-w / 2} width={400} height={w} />
                        </g>
                      )}
                      {lane > 0 && <rect className={className} opacity={lane} x={-200} y={-w / 2} width={400} height={w} />}
                    </g>
                  );
                }
                if (skill?.shape === "line" && skill.w)
                  return <rect key={key} className={className} opacity={objectAlpha(skill, from, time)} transform={`${ground(x, y)} rotate(${deg})`} x={-200} y={-metres(skill.w) / 2} width={400} height={metres(skill.w)} />;
                // A cross: two arms `w` wide reaching `r` each way, one outline.
                if (skill?.shape === "cross" && skill.w && skill.r) {
                  const [h, l] = [metres(skill.w) / 2, metres(skill.r)];
                  return <path key={key} className={className} opacity={objectAlpha(skill, from, time)} transform={`${ground(x, y)} rotate(${deg})`}
                    d={`M${-l} ${-h}H${-h}V${-l}H${h}V${-h}H${l}V${h}H${h}V${l}H${-h}V${h}H${-l}Z`} />;
                }
                // A ring from `r0` to `r` around the object (a player's ring).
                if (skill?.shape === "donut" && skill.r)
                  return <path key={key} className={className} transform={ground(x, y)} fillRule="evenodd" d={wedge(metres(skill.r), 360) + wedge(metres(skill.r0 ?? 0), 360)} />;
                // Two opposite fans `angle` wide along the object's heading (they turn as the game sends it again).
                if (skill?.shape === "fans" && skill.r)
                  return <path key={key} className={className} transform={`${ground(x, y)} rotate(${deg})`} d={wedge(metres(skill.r), skill.angle ?? 30) + sector(metres(skill.r), 180 - (skill.angle ?? 30) / 2, 180 + (skill.angle ?? 30) / 2)} />;
                // A laser of a wall: `w` wide across its way (the lasers stand 6 m apart: the floor between them is safe), waiting where
                // it came (orange), then running (red).
                if (skill?.shape === "wall") {
                  const piece = wallAt(skill, object, time);
                  return piece && <rect key={key} className={danger(piece.running, skill.uncertain)} transform={`${ground(piece.x, piece.y)} rotate(${deg})`}
                    x={-metres(WALL_M) / 2} y={-metres(skill.w ?? 6) / 2} width={metres(WALL_M)} height={metres(skill.w ?? 6)} />;
                }
                // A ring has no size in the table: it grows from the object and reaches the far side as the object leaves.
                if (skill?.shape === "ring")
                  return ringsAt(skill, object, time, durationMs, arena?.side ?? box.side / 100).map((ring, k) => (
                    <circle key={key + k} className="cbArenaRing" transform={ground(ring.x, ring.y)} r={Math.max(0.8, metres(ring.r))} />
                  ));
                // The odd orb a red diamond, the others blue discs, each with its letter.
                if (skill?.shape === "circle" && skill.r && (look === "red" || look === "blue")) {
                  const r = metres(skill.r);
                  return (
                    <g key={key} transform={ground(x, y)}>
                      {look === "red" ? <path className={className} d={`M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`} /> : <circle className={className} r={r} />}
                      <text className="cbArenaName" dy="0.35em">{look === "red" ? "R" : "B"}</text>
                    </g>
                  );
                }
                if (skill?.shape === "circle" && skill.r) return <circle key={key} className={className} transform={ground(x, y)} r={metres(skill.r)} />;
                // A puddle that grows in steps while it stays (the bomb's).
                const stage = skill?.stages && stageR(skill.stages, time - from);
                if (stage) return <circle key={key} className={`${danger(true, skill?.uncertain)} pool`} transform={ground(x, y)} r={metres(stage)} />;
                return <circle key={key} className="cbArenaObject" transform={ground(x, y)} r={0.7} />;
              })}
              {/* A circle under every player where they stand at the cast's end (they move off it before the hit). */}
              {mechs.filter(({ skill }) => skill.shape === "spread").flatMap(({ ms, skill, castMs }) => placed.filter((pawn) => !pawn.boss).map(({ track }) => {
                const at = spotAt(track.spots, Math.min(time, ms + castMs));
                return <circle key={`s${ms}${skill.id}${track.actorId}`} className={danger(time >= ms + skill.impactMs, skill.uncertain)}
                  opacity={zoneAlpha(ms, ms + skill.impactMs, time)} transform={ground(at.x, at.y)} r={metres(skill.r ?? 5)} />;
              }))}
              {/* Lanes from the boss or its helper towards the marked player, locked before the hit. */}
              {lanes.map(({ ms, skill, target: aimAt, origin }) => {
                const from = origin ?? (bossTrack && spotAt(bossTrack.spots, time));
                const track = tracks.find((row) => row.actorId === aimAt);
                const deg = from && track ? laneAim(from, (at) => spotAt(track.spots, at), ms, skill.impactMs, time) : undefined;
                if (!from || deg === undefined) return null;
                return <rect key={`l${ms}${skill.id}`} className={danger(time >= ms + skill.impactMs, skill.uncertain)} opacity={zoneAlpha(ms, ms + skill.impactMs, time)}
                  transform={`${ground(from.x, from.y)} rotate(${deg})`} y={-metres(skill.w ?? 1) / 2} width={metres(skill.r ?? 40)} height={metres(skill.w ?? 1)} />;
              })}
              {boss && heading !== undefined && (
                <g transform={`translate(${boss.left} ${boss.top}) rotate(${heading})`}>
                  {facingAreas.map(({ ms, skill }) => {
                    const className = danger(time >= ms + skill.impactMs, skill.uncertain);
                    const key = ms + skill.id;
                    const alpha = zoneAlpha(ms, ms + skill.impactMs, time);
                    const area = (() => {
                      if (skill.shape === "donut")
                        return <path key={key} className={className} opacity={alpha} fillRule="evenodd" d={wedge(metres(skill.r ?? 10), 360) + wedge(metres(skill.r0 ?? 0), 360)} />;
                      // A line from `r0` to `r` metres along the facing (across the arena without `r`).
                      if (skill.shape === "line") {
                        const near = metres(skill.r0 ?? 0);
                        return <rect key={key} className={className} opacity={alpha} x={near} y={-metres(skill.w ?? 1) / 2} width={skill.r ? metres(skill.r) - near : 200} height={metres(skill.w ?? 1)} />;
                      }
                      if (skill.shape === "wings")
                        return sectorsAt(skill, ms, time).map(({ a0, a1, hit, alpha: a }) => <path key={key + a0} className={danger(time >= hit)} opacity={a} d={sector(metres(skill.r ?? 60), a0, a1)} />);
                      if (skill.shape === "rays")
                        return Array.from({ length: skill.n ?? 12 }, (_, k) => (
                          <rect key={key + k} className={className} opacity={alpha} transform={`rotate(${(360 * k) / (skill.n ?? 12)})`} y={-metres(skill.w ?? RAY_M) / 2} width={metres(skill.r ?? 10)} height={metres(skill.w ?? RAY_M)} />
                        ));
                      // A claw: from the boss's right paw, its arc outlined until the hit, then raked from right to left.
                      if (skill.shape === "claw") {
                        const [r, deg, hit] = [metres(skill.r ?? 10), skill.angle ?? 90, ms + skill.impactMs];
                        return (
                          <g key={key} transform={`translate(0 ${metres(skill.paw ?? 0)})`} opacity={alpha}>
                            {time < hit ? <path className="cbArenaDanger" d={wedge(r, deg)} />
                              : <path className={className} d={sector(r, deg / 2 - Math.max(1, sweepAt(hit, time, CLAW_SWEEP_MS) * deg), deg / 2)} />}
                          </g>
                        );
                      }
                      // A disc off the boss, `at` metres and degrees off its facing.
                      if (skill.shape === "disc" && skill.at) {
                        const [m, deg] = skill.at;
                        const a = (deg * Math.PI) / 180;
                        return <circle key={key} className={className} opacity={alpha} cx={metres(m) * Math.cos(a)} cy={metres(m) * Math.sin(a)} r={metres(skill.r ?? 5)} />;
                      }
                      // A cross: two arms `w` wide reaching `r` each way.
                      if (skill.shape === "cross") {
                        const [h, l] = [metres(skill.w ?? 6) / 2, metres(skill.r ?? 50)];
                        return <path key={key} className={className} opacity={alpha} d={`M${-l} ${-h}H${-h}V${-l}H${h}V${-h}H${l}V${h}H${h}V${l}H${-h}V${h}H${-l}Z`} />;
                      }
                      // A sector from `r0` (0: from the boss) to `r` metres.
                      return <path key={key} className={className} opacity={alpha} fillRule="evenodd"
                        d={wedge(metres(skill.r ?? 5), skill.angle ?? 90) + (skill.r0 ? wedge(metres(skill.r0), skill.angle ?? 90) : "")} />;
                    })();
                    // Turned off the facing (a cross turned 45°, an area behind the boss), or held on a fixed direction.
                    const turn = (skill.yaw !== undefined ? skill.yaw - heading : 0) + (skill.rot ?? 0);
                    return turn ? <g key={key} transform={`rotate(${turn})`}>{area}</g> : area;
                  })}
                  <path className="cbArenaFacing" d={wedge(FACING_R, FACING_DEG)} />
                </g>
              )}
            </g>
          </svg>
        )}
        {/* Trails: the last 2.5 s of each way, fading towards the tail. */}
        {placed.map(({ track, boss: isBoss, cls, trail }) => (
          <g key={"t" + track.actorId} className="cbArenaTrail" aria-hidden="true" style={{ "--c": isBoss ? "var(--pm-err)" : classColor(cls!) } as CSSProperties}>
            {trail.slice(1).map(([x, y], k) => {
              const [x0, y0] = trail[k];
              return x0 === x && y0 === y ? null : <line key={k} x1={x0} y1={y0} x2={x} y2={y} opacity={(0.5 * (k + 1)) / (trail.length - 1)} />;
            })}
          </g>
        ))}
        {boss && target && !boss.dead && <line className="cbArenaAim" x1={boss.left} y1={boss.top} x2={target.left} y2={target.top} />}
        {boss && placed.map(({ track, boss: isBoss, dead, left, top, cls }) => {
          const hit = hits.get(track.actorId);
          return !isBoss && !dead && hit && (
            <line key={"h" + track.actorId} className="cbArenaHit" x1={left} y1={top} x2={boss.left} y2={boss.top}
              style={{ "--c": classColor(cls!), opacity: 0.6 * (1 - (time - hit.atMs) / HIT_MS) } as CSSProperties} />
          );
        })}
        {placed.map(({ track, boss: isBoss, name, cls, left, top, dead }) => {
          if (isBoss)
            return (
              <g key={track.actorId} className={`cbArenaBoss${dead ? " dead" : ""}`} transform={`translate(${left} ${top})`}>
                <title>{[name, hp.hp === null ? t("combat.replay.hpUnknown") : `${hp.estimated ? "≈ " : ""}${fmt(hp.hp, lang)} HP`, hp.estimated && t("combat.replay.hpEstimated")].filter(Boolean).join(" · ")}</title>
                <circle className="cbArenaHpTrack" r={RING_R} />
                {hpFrac > 0 && <path className={`cbArenaHp${hp.estimated ? " est" : ""}`} d={arc(RING_R, hpFrac)} />}
                {heading !== undefined && <path className="cbArenaNotch" transform={`rotate(${heading})`} d={`M${RING_R + 0.4} -1L${RING_R + 1.9} 0L${RING_R + 0.4} 1Z`} />}
                {portrait ? (
                  <>
                    <clipPath id={clipId}><circle r={TOKEN_R} /></clipPath>
                    <image href={portrait} x={-TOKEN_R} y={-TOKEN_R} width={TOKEN_R * 2} height={TOKEN_R * 2} clipPath={`url(#${clipId})`} preserveAspectRatio="xMidYMid slice" />
                    <circle className="cbArenaBossEdge" r={TOKEN_R} />
                  </>
                ) : <rect className="cbArenaBossMark" x={-BOSS_R} y={-BOSS_R} width={BOSS_R * 2} height={BOSS_R * 2} rx={0.4} transform="rotate(45) scale(0.82)" />}
              </g>
            );
          const on = track.actorId === selected;
          const icon = cls && art(cls);
          const team = teamAt(scene?.teams, track.actorId, time);
          const teamName = team === 1 ? t("combat.replay.teamRed") : team === 2 ? t("combat.replay.teamBlue") : undefined;
          // Rahu's bomb: a ring that empties as its time runs out, and the seconds left.
          const bomb = dead ? undefined : debuffAt(scene?.debuffs, track.actorId, time);
          const bombName = bomb && `${t("combat.replay.bomb")} ${Math.ceil(bomb.left / 1000)} s`;
          const hit = (on || names) && !dead ? hits.get(track.actorId) : undefined;
          const struck = hurt.get(track.actorId) ?? [];
          const ring = struck[struck.length - 1];
          const ringAge = ring ? (time - ring.atMs) / TAKEN_RING_MS : 1;
          const className = `cbArenaPawn${dead ? " dead" : ""}${on ? " on" : ""}${selected !== undefined && !on ? " dim" : ""}`;
          return (
            <g key={track.actorId} className={className} transform={`translate(${left} ${top})`} style={{ "--c": classColor(cls!) } as CSSProperties}
              onClick={() => onSelect(track.actorId)}>
              <title>{[name, teamName, bombName, dead && t("combat.replay.dead")].filter(Boolean).join(" · ")}</title>
              {teamName && <circle className={`cbArenaTeam team${team}`} r={PAWN_R + 1} />}
              {bomb && <circle className="cbArenaBombReach" r={metres(BOMB_REACH_M)} />}
              {bomb && <path className="cbArenaBomb" d={arc(PAWN_R + 1.4, bomb.frac)} />}
              {ringAge < 1 && <circle className="cbArenaStruck" r={PAWN_R + 0.3 + ringAge * 1.6} opacity={1 - ringAge} />}
              <circle r={PAWN_R} />
              {dead ? <SkullIcon x={-1.3} y={-1.3} size={2.6} weight="fill" className="cbArenaSkull" />
                : icon ? <image href={icon} x={-1.5} y={-1.5} width={3} height={3} />
                : <text className="cbArenaInit" dy="0.35em">{CLASSES[cls!]?.[0]}</text>}
              {(on || names || labels) && <text className="cbArenaName" y={-PAWN_R - 1}>{on || names ? name : shortName(name)}</text>}
              {bomb && (
                <g className="cbArenaBombTag" transform={`translate(${PAWN_R + 0.6} ${PAWN_R - 0.4})`}>
                  <BombIcon x={0} y={0} size={2.4} weight="fill" />
                  <text x={2.6} y={1.2} dy="0.35em">{Math.ceil(bomb.left / 1000)}</text>
                </g>
              )}
              {eyes.has(track.actorId) && !dead && <EyeIcon x={-1.4} y={-PAWN_R - (on || names || labels ? 5.6 : 3.4)} size={2.8} weight="fill" className="cbArenaEye" />}
              {hit?.kind === "hit" && <text className="cbArenaName cbArenaSkill" y={PAWN_R + 2.2}>{hit.skill}</text>}
            </g>
          );
        })}
        {/* Floating numbers, drawn last so no pawn covers them: rise with an ease-out, hold, then fade. A big hit's lane
            (left, middle, right) comes from its own time, so it never jumps when a newer one arrives. */}
        {boss && bigHits.map((hit, k) => {
          const p = (time - hit.atMs) / BIG_HIT_MS;
          const cls = classOf.get(hit.actorId);
          return (
            <text key={"b" + k} className="cbArenaFloat" x={boss.left + (Math.floor(hit.atMs / STEP_MS) % 3 - 1) * 6} y={boss.top - RING_R - 1.5 - (1 - (1 - p) ** 2) * 5}
              opacity={Math.min(1, 2 * (1 - p))} style={{ "--c": cls ? classColor(cls) : "var(--pm-t1)" } as CSSProperties}>
              {fmt(hit.damage!, lang)}
            </text>
          );
        })}
        {placed.flatMap(({ track, left, top, boss: isBoss }) => isBoss ? [] : (hurt.get(track.actorId) ?? []).map((hit, k) => {
          const p = (time - hit.atMs) / TAKEN_MS;
          return (
            <text key={`d${track.actorId}-${k}`} className="cbArenaFloat taken" x={left + PAWN_R + 0.6} y={top - 0.6 - k * 2.4 - (1 - (1 - p) ** 2) * 3} opacity={Math.min(1, 2 * (1 - p))}>
              −{fmt(hit.damage, lang)}
            </text>
          );
        }))}
        {board && time < board.impact && (
          <text className="cbArenaCountdown" x={floor.x + floor.side / 2} y={floor.y + 4}>
            {t("combat.replay.wipeIn", { s: ((board.impact - time) / 1000).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}
          </text>
        )}
      </svg>
      <span className="cbArenaScale">{t("combat.replay.arenaGrid", { m: GRID_M })}</span>
      {/* Without damage taken the arena cannot show what hit the players: say so rather than stay mute. */}
      {!taken && <span className="cbArenaNote">{t("combat.replay.takenOld")}</span>}
    </div>
  );
}
