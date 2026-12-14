import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon, SkullIcon } from "@phosphor-icons/react";
import type { T } from "../../i18n";
import { art, CLASSES, fmt } from "../../ui";
import { Av, Chart, classColor, clock, path, playerName, type FightRecord, type FightRow } from "./parts";
import {
  arenaBox, buildArenaTracks, buildFightReplay, castsAt, deadAt, headingAt, marksAt, mechObject, mechSkill, objectsAt, replayCountAt,
  replayDamageSeries, spotAt, teamAt, type ArenaTrack, type ReplayEvent,
} from "./replay";

const SPEEDS = [0.5, 1, 2, 4];
const FEED_SIZE = 20;
/** Pawn radius and boss half side, in hundredths of the arena side. */
const PAWN_R = 2.1;
const BOSS_R = 2.6;
/** Grid square sizes in metres: the first that cuts the arena in at most this many squares. */
const GRID_M = [1, 2, 5, 10, 20, 50, 100, 200, 500];
const GRID_MAX = 12;
/** A hit's line from the player to the boss stays this long (replay ms). */
const HIT_MS = 400;
/** Facing wedge in front of the boss: radius (hundredths of the arena side) and width (degrees). */
const FACING_R = 9;
const FACING_DEG = 50;
/** Ground marker radius when its skill has none in the table (m). */
const MARK_M = 3;
/** Boss skills drawn around the boss along its facing while they are on their way to the hit. */
const FACING_SHAPES = ["cone", "back", "line"];
const preciseTime = (atMs: number) => clock(atMs / 1000) + "." + String(atMs % 1000).padStart(3, "0");

type Props = {
  record: FightRecord;
  players: FightRow[];
  t: T;
  lang: string;
  /** Own window: the arena fills it, with the players beside and the timeline below; Space plays and pauses. */
  detached?: boolean;
  /** Button in the arena's head (open in a window, full screen). */
  action?: ReactNode;
};

export default function FightReplay({ record, players, t, lang, detached, action }: Props) {
  const replay = useMemo(() => buildFightReplay(record), [record]);
  const { durationMs } = replay;
  const [time, setTime] = useState(0);
  const position = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState<number>();
  const tracks = useMemo(() => buildArenaTracks(record.track ?? [], record.deaths), [record.track, record.deaths]);
  const box = useMemo(() => arenaBox(tracks), [tracks]);
  const participants = useMemo(() => {
    const rows = new Map(players.map((row) => [row.key, row]));
    const names = new Map(record.actors.map((actor) => [actor.actorId, playerName(actor)]));
    return [...replay.tracks].map(([id, track]) => ({
      id,
      name: rows.get(id)?.n ?? names.get(id) ?? "#" + id,
      cls: rows.get(id)?.cls,
      track,
    })).sort((a, b) => b.track[b.track.length - 1].damage - a.track[a.track.length - 1].damage || a.id - b.id);
  }, [players, record.actors, replay.tracks]);
  const names = useMemo(() => new Map(participants.map((row) => [row.id, row.name])), [participants]);
  const events = useMemo(() => selected === undefined ? replay.events : replay.events.filter((event) => event.actorId === selected), [replay.events, selected]);
  const deathTimes = useMemo(() => [...new Set(events.filter((event) => event.kind === "death").map((event) => event.atMs))], [events]);
  const series = useMemo(() => {
    const values = replayDamageSeries(events, durationMs);
    const cls = participants.find((row) => row.id === selected)?.cls;
    return [{ key: "replay", col: cls ? classColor(cls) : "var(--pm-red)", d: path(values, Math.max(1, ...values) * 1.1) }];
  }, [events, durationMs, participants, selected]);

  useEffect(() => {
    if (!playing) return;
    const origin = position.current;
    const started = performance.now();
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      const current = Math.min(durationMs, origin + (now - started) * speed);
      position.current = current;
      setTime(current);
      if (current >= durationMs) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
  }, [durationMs, playing, speed]);

  const seek = (atMs: number) => {
    setPlaying(false);
    position.current = Math.min(durationMs, Math.max(0, atMs));
    setTime(position.current);
  };

  const toggle = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (position.current >= durationMs) seek(0);
    setPlaying(true);
  };

  // Space plays and pauses the window's replay, unless a control that uses it has the focus.
  useEffect(() => {
    if (!detached) return;
    const key = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || (event.target as Element).closest?.("button, select, textarea, input:not([type=range])")) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [detached, playing, durationMs]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!replay.events.length) return <p className="card cbReplayEmpty">{t("combat.replay.noEvents")}</p>;

  const seen = replayCountAt(events, time);
  const previous = events[replayCountAt(events, Math.ceil(time) - 1) - 1];
  const next = events[seen];
  const recent = events.slice(Math.max(0, seen - FEED_SIZE), seen).reverse();
  const fraction = (atMs: number) => (100 * atMs / Math.max(1, durationMs)) + "%";
  const elapsed = clock(time / 1000) + " / " + clock(durationMs / 1000);

  const controls = (
    <div className="cbReplayControls">
      <button type="button" className="btn fill" disabled={!durationMs} onClick={toggle}>
        {playing ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
        {t(playing ? "combat.replay.pause" : "combat.replay.play")}
      </button>
      <button type="button" className="btn" aria-label={t("combat.replay.previous")} title={t("combat.replay.previous")} disabled={!previous} onClick={() => previous && seek(previous.atMs)}>
        <SkipBackIcon aria-hidden="true" />
      </button>
      <button type="button" className="btn" aria-label={t("combat.replay.next")} title={t("combat.replay.next")} disabled={!next} onClick={() => next && seek(next.atMs)}>
        <SkipForwardIcon aria-hidden="true" />
      </button>
      <label className="cbReplayRange">
        <input type="range" min={0} max={Math.max(1, durationMs)} step={1} value={Math.floor(time)} disabled={!durationMs}
          aria-label={t("combat.replay.position")} aria-valuetext={elapsed} onChange={(event) => seek(Number(event.target.value))} />
        <span className="mono">{elapsed}</span>
      </label>
      <label className="cbReplaySelect">
        {t("combat.replay.speed")}
        <select className="cbSelect" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
          {SPEEDS.map((rate) => <option key={rate} value={rate}>{rate.toLocaleString(lang)}×</option>)}
        </select>
      </label>
    </div>
  );

  const timeline = (
    <div className="cbReplayTimeline">
      <div className="cbReplayChartHead">
        <h2 className="kicker">{t("combat.dpsOverTime")}</h2>
        <label className="cbReplaySelect">
          {t("combat.col.player")}
          <select className="cbSelect" value={selected ?? ""} onChange={(event) => setSelected(event.target.value === "" ? undefined : Number(event.target.value))}>
            <option value="">{t("combat.replay.allPlayers")}</option>
            {participants.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>
      </div>
      <Chart lines={series} sel="replay" label={t("combat.dpsOverTime")} className="cbReplayChart"
        style={{ height: undefined, cursor: "crosshair" }}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          if (rect.width) seek(((event.clientX - rect.left) / rect.width) * durationMs);
        }}
        over={
          <>
            {deathTimes.map((atMs) => <span key={atMs} aria-hidden="true" className="cbReplayDeathMark" style={{ left: fraction(atMs) }} />)}
            <span aria-hidden="true" className="cbReplayCursor" style={{ left: fraction(time) }} />
          </>
        } />
      <div className="cbTicks">
        {[0, 1, 2, 3, 4].map((index) => <span key={index}>{clock((durationMs * index) / 4000)}</span>)}
      </div>
      {replay.estimates && <p className="cbReplayNote">{t("combat.replay.estimated")}</p>}
      {replay.incomplete && <p className="cbReplayNote">{t("combat.replay.incomplete")}</p>}
    </div>
  );

  const arena = box && (
    <FightArena record={record} players={players} tracks={tracks} box={box} time={time} selected={selected} events={replay.events} durationMs={durationMs}
      onSelect={(id) => setSelected(id === selected ? undefined : id)} t={t} action={action} names={detached} />
  );

  // Beside the arena in its own window the table is the legend: only who is on the map.
  const listed = detached && box ? participants.filter((row) => tracks.some((track) => track.actorId === row.id)) : participants;
  const table = (
    <section className="card cbReplaySection" aria-label={t("combat.col.player")}>
      <div className="cbReplayTable">
        <table>
          <thead>
            <tr>
              <th scope="col">{t("combat.col.player")}</th>
              <th scope="col">{t("combat.col.totalDmg")}</th>
              <th scope="col">{t("combat.replay.avgDps")}</th>
              <th scope="col">{t("combat.col.hits")}</th>
              <th scope="col">{t("combat.tab.deaths")}</th>
            </tr>
          </thead>
          <tbody>
            {listed.map((row) => {
              const point = row.track[replayCountAt(row.track, time) - 1];
              const damage = point?.hits && !point.measuredHits ? null : point?.damage ?? 0;
              return (
                <tr key={row.id} className={row.id === selected ? "cbReplaySelected" : undefined}>
                  <th scope="row"><span className="cbReplayWho">{row.cls && <Av cls={row.cls} size={20} bare />}{row.name}</span></th>
                  <td>{damage === null ? "—" : fmt(damage, lang)}</td>
                  <td>{damage === null || time === 0 ? "—" : fmt((damage * 1000) / time, lang)}</td>
                  <td>{point?.hits ?? 0}</td>
                  <td>{point?.deaths ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );

  if (detached && arena)
    return (
      <div className="cbReplayWin">
        <section className="card cbReplaySection cbReplayWinArena">{arena}</section>
        {table}
        <section className="card cbReplaySection cbReplayWinBar">{controls}{timeline}</section>
      </div>
    );

  return (
    <div className="cbReplay">
      <section className="card cbReplaySection" aria-label={t("combat.tab.replay")}>
        {controls}
        {arena ? <div className="cbReplayStage">{arena}{timeline}</div> : timeline}
      </section>

      <div className="cbReplayPanels">
        {table}
        <section className="card cbReplaySection">
          <h2 className="kicker">{t("combat.replay.events")}</h2>
          {recent.length === 0 ? <p className="cbReplayNote">{t("combat.replay.noEventsYet")}</p> : (
            <ol className="cbReplayEvents">
              {recent.map((event, index) => (
                <li key={seen - 1 - index}>
                  <button type="button" className="cbReplayEvent" onClick={() => seek(event.atMs)}>
                    <span className="mono">{preciseTime(event.atMs)}</span>
                    <span className="cbReplayEventText">
                      <span>{names.get(event.actorId)}{event.kind === "death" && <strong> · {t("combat.replay.death")}</strong>}</span>
                      <small>{event.kind === "death" ? [event.killer || t("combat.killerUnknown"), event.skill].filter(Boolean).join(" · ") : event.skill}</small>
                    </span>
                    <span className="mono">{event.damage === null ? "—" : (event.kind === "hit" && event.estimated ? "≈" : "") + fmt(event.damage, lang)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

/** Wedge from the origin along +x, `deg` wide; a full turn is a disc. */
const wedge = (r: number, deg: number) => {
  if (deg >= 360) return `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const a = (deg / 2) * (Math.PI / 180);
  const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
  return `M0 0L${x} ${-y}A${r} ${r} 0 ${deg > 180 ? 1 : 0} 1 ${x} ${y}Z`;
};

/**
 * Top view of the fight at `time`: players by class, the boss as a red diamond, the dead grey with a skull.
 * Actors that are neither a known player nor the boss are left out. The clock is the replay's: no animation of its own.
 * Boss fights with a scene add, under the pawns, where the boss faces, its skills on their way to the hit, ground markers
 * and mechanic objects; over the floor a line from each player to the boss on a hit, and the Colours team on the pawn.
 */
function FightArena({ record, players, tracks, box, time, selected, onSelect, t, action, names, events, durationMs }: {
  record: FightRecord;
  players: FightRow[];
  tracks: ArenaTrack[];
  box: NonNullable<ReturnType<typeof arenaBox>>;
  time: number;
  selected?: number;
  onSelect: (actorId: number) => void;
  t: T;
  action?: ReactNode;
  /** Every player's name over its pawn (own window), not only the selected one's. */
  names?: boolean;
  /** Every player's hits and deaths, in time order. */
  events: ReplayEvent[];
  durationMs: number;
}) {
  const pawns = useMemo(() => {
    const rows = new Map(players.map((row) => [row.key, row]));
    return tracks.flatMap((track) => {
      if (track.actorId === record.targetId) return [{ track, boss: true, name: record.bossName, cls: undefined as string | undefined }];
      const row = rows.get(track.actorId);
      return row ? [{ track, boss: false, name: row.n, cls: row.cls }] : [];
    }).sort((a, b) => Number(b.boss) - Number(a.boss) || Number(a.track.actorId === selected) - Number(b.track.actorId === selected));
  }, [tracks, players, record.targetId, record.bossName, selected]);
  const gridCm = 100 * (GRID_M.find((m) => box.side / (m * 100) <= GRID_MAX) ?? GRID_M[GRID_M.length - 1]);
  const lines = [];
  for (let at = Math.ceil(box.x / gridCm) * gridCm; at < box.x + box.side; at += gridCm) lines.push(["x", (at - box.x) / box.side * 100] as const);
  for (let at = Math.ceil(box.y / gridCm) * gridCm; at < box.y + box.side; at += gridCm) lines.push(["y", (at - box.y) / box.side * 100] as const);
  // World (cm) → arena (hundredths of its side), kept inside the edge. A map image calibrated for `record.map` would
  // be drawn under the grid through this same transform.
  const place = (x: number, y: number, r: number) => [
    Math.min(100 - r, Math.max(r, (x - box.x) / box.side * 100)),
    Math.min(100 - r, Math.max(r, (y - box.y) / box.side * 100)),
  ];
  // Ground shapes keep their true place and size (not kept inside the edge); the floor clips them.
  const ground = (x: number, y: number) => `translate(${(x - box.x) / box.side * 100} ${(y - box.y) / box.side * 100})`;
  const metres = (m: number) => m * 10000 / box.side;

  const placed = pawns.map((pawn) => {
    const { x, y } = spotAt(pawn.track.spots, time);
    const [left, top] = place(x, y, pawn.boss ? BOSS_R * 1.42 : PAWN_R);
    return { ...pawn, left, top, dead: deadAt(pawn.track.dead, time) };
  });
  const boss = placed.find((pawn) => pawn.boss);
  const { scene, mobCode, targetId } = record;
  const heading = headingAt(scene?.headings, time);
  const bossCasts = castsAt(scene?.casts, time).filter(([, caster]) => caster === targetId);
  const cast = bossCasts[bossCasts.length - 1];
  const castSkill = cast && mechSkill(mobCode, cast[2]);
  // A boss skill's area shows from its announced cast to its hit, around the boss along where it faces now.
  const facingAreas = boss && heading !== undefined ? (scene?.casts ?? []).flatMap(([ms, caster, code]) => {
    const skill = caster === targetId ? mechSkill(mobCode, code) : undefined;
    return skill && FACING_SHAPES.includes(skill.shape) && ms <= time && time < ms + skill.impactMs ? [{ ms, skill }] : [];
  }) : [];
  // The last hit of each player in the last HIT_MS: one line each, however fast they hit.
  const hits = new Map<number, ReplayEvent>();
  for (const event of events.slice(replayCountAt(events, time - HIT_MS), replayCountAt(events, time))) if (event.kind === "hit") hits.set(event.actorId, event);

  return (
    <div className="cbArena">
      <div className="cbReplayChartHead">
        <h2 className="kicker">{t("combat.replay.arena")}</h2>
        <span className="cbArenaScale">{t("combat.replay.arenaGrid", { m: gridCm / 100 })}</span>
        {action}
      </div>
      {/* The row stays when no cast is under way, so the arena does not jump. */}
      {scene?.casts && (
        <div className={`cbArenaCast${castSkill?.lethal ? " lethal" : ""}`} style={{ visibility: cast ? undefined : "hidden" }}>
          <span className="cbArenaCastLabel">{t(castSkill?.lethal ? "mech.lethal" : "combat.replay.cast")}</span>
          <span className="cbArenaCastName">{cast && (castSkill?.name ?? "#" + cast[2])}</span>
          <span className="mono">{cast && ((cast[0] + cast[3] - time) / 1000).toFixed(1) + " s"}</span>
          <span className="cbArenaCastBar"><span style={{ transform: `scaleX(${cast ? Math.min(1, (time - cast[0]) / Math.max(1, cast[3])) : 0})` }} /></span>
        </div>
      )}
      <svg viewBox="0 0 100 100" className="cbArenaMap" role="img" aria-label={`${t("combat.replay.arena")} ${clock(time / 1000)}`}>
        <rect className="cbArenaFloor" width={100} height={100} rx={1} />
        {lines.map(([axis, at]) => axis === "x"
          ? <line key={"x" + at} className="cbArenaGrid" x1={at} x2={at} y1={0} y2={100} />
          : <line key={"y" + at} className="cbArenaGrid" y1={at} y2={at} x1={0} x2={100} />)}
        {scene && (
          <svg width={100} height={100} aria-hidden="true">
            {marksAt(scene.marks, time).map(([ms, code, x, y], index) => {
              const skill = mechSkill(mobCode, code);
              return <circle key={`m${ms}-${index}`} className={`cbArenaDanger${skill?.lethal ? " lethal" : ""}`} transform={ground(x, y)} r={metres(skill?.r ?? MARK_M)} />;
            })}
            {objectsAt(scene.objects, time).map(([from, until, code, x, y, deg], index) => {
              const skill = mechObject(mobCode, code);
              const className = `cbArenaDanger${skill?.lethal ? " lethal" : ""}`;
              const key = `o${from}-${index}`;
              if (skill?.shape === "line" && skill.w)
                return <rect key={key} className={className} transform={`${ground(x, y)} rotate(${deg})`} x={-200} y={-metres(skill.w) / 2} width={400} height={metres(skill.w)} />;
              // A ring has no size in the table: it grows from the object and reaches the far side as the object leaves.
              if (skill?.shape === "ring") {
                const span = (until === -1 ? durationMs : until) - from;
                return <circle key={key} className="cbArenaRing" transform={ground(x, y)} r={Math.max(0.8, 100 * (time - from) / Math.max(1, span))} />;
              }
              if (skill?.shape === "circle" && skill.r) return <circle key={key} className={className} transform={ground(x, y)} r={metres(skill.r)} />;
              return <circle key={key} className="cbArenaObject" transform={ground(x, y)} r={0.7} />;
            })}
            {boss && heading !== undefined && (
              <g transform={`translate(${boss.left} ${boss.top}) rotate(${heading})`}>
                {facingAreas.map(({ ms, skill }) => {
                  const className = `cbArenaDanger${skill.lethal ? " lethal" : ""}`;
                  if (skill.shape === "line") return <rect key={ms + skill.id} className={className} y={-metres(skill.w ?? 1) / 2} width={200} height={metres(skill.w ?? 1)} />;
                  return <path key={ms + skill.id} className={className} d={wedge(metres(skill.r ?? 5), skill.angle ?? 90)}
                    transform={skill.shape === "back" ? "rotate(180)" : undefined} />;
                })}
                <path className="cbArenaFacing" d={wedge(FACING_R, FACING_DEG)} />
              </g>
            )}
          </svg>
        )}
        {boss && placed.map(({ track, boss: isBoss, dead, left, top, cls }) => {
          const hit = hits.get(track.actorId);
          return !isBoss && !dead && hit && (
            <line key={"h" + track.actorId} className="cbArenaHit" x1={left} y1={top} x2={boss.left} y2={boss.top}
              style={{ "--c": classColor(cls!), opacity: 0.75 * (1 - (time - hit.atMs) / HIT_MS) } as CSSProperties} />
          );
        })}
        {placed.map(({ track, boss: isBoss, name, cls, left, top, dead }) => {
          const on = track.actorId === selected;
          const icon = cls && art(cls);
          const team = isBoss ? undefined : teamAt(scene?.teams, track.actorId, time);
          const teamName = team === 1 ? t("combat.replay.teamRed") : team === 2 ? t("combat.replay.teamBlue") : undefined;
          const hit = (on || names) && !dead ? hits.get(track.actorId) : undefined;
          const className = `cbArenaPawn${isBoss ? " boss" : ""}${dead ? " dead" : ""}${on ? " on" : ""}${selected !== undefined && !on && !isBoss ? " dim" : ""}`;
          return (
            <g key={track.actorId} className={className} transform={`translate(${left} ${top})`} style={{ "--c": isBoss ? "var(--pm-red)" : classColor(cls!) } as CSSProperties}
              onClick={isBoss ? undefined : () => onSelect(track.actorId)}>
              <title>{[name, teamName, dead && t("combat.replay.death")].filter(Boolean).join(" · ")}</title>
              {teamName && <circle className={`cbArenaTeam team${team}`} r={PAWN_R + 0.7} />}
              {isBoss ? <rect x={-BOSS_R} y={-BOSS_R} width={BOSS_R * 2} height={BOSS_R * 2} rx={0.4} transform="rotate(45)" /> : <circle r={PAWN_R} />}
              {dead ? <SkullIcon x={-1.3} y={-1.3} size={2.6} weight="fill" className="cbArenaSkull" />
                : icon ? <image href={icon} x={-1.5} y={-1.5} width={3} height={3} />
                : !isBoss && <text className="cbArenaInit" dy="0.35em">{CLASSES[cls!]?.[0]}</text>}
              {(on || (names && !isBoss)) && <text className="cbArenaName" y={-PAWN_R - 1}>{name}</text>}
              {hit?.kind === "hit" && <text className="cbArenaName cbArenaSkill" y={PAWN_R + 2.2}>{hit.skill}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
