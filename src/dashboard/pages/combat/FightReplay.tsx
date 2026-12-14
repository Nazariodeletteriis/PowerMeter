import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon, SkullIcon } from "@phosphor-icons/react";
import type { T } from "../../i18n";
import { art, CLASSES, fmt } from "../../ui";
import { Av, Chart, classColor, clock, path, playerName, type FightRecord, type FightRow } from "./parts";
import { arenaBox, buildArenaTracks, buildFightReplay, deadAt, replayCountAt, replayDamageSeries, spotAt, type ArenaTrack } from "./replay";

const SPEEDS = [0.5, 1, 2, 4];
const FEED_SIZE = 20;
/** Pawn radius and boss half side, in hundredths of the arena side. */
const PAWN_R = 2.1;
const BOSS_R = 2.6;
/** Grid square sizes in metres: the first that cuts the arena in at most this many squares. */
const GRID_M = [1, 2, 5, 10, 20, 50, 100, 200, 500];
const GRID_MAX = 12;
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
    <FightArena record={record} players={players} tracks={tracks} box={box} time={time} selected={selected}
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

/**
 * Top view of the fight at `time`: players by class, the boss as a red diamond, the dead grey with a skull.
 * Actors that are neither a known player nor the boss are left out. The clock is the replay's: no animation of its own.
 */
function FightArena({ record, players, tracks, box, time, selected, onSelect, t, action, names }: {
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

  return (
    <div className="cbArena">
      <div className="cbReplayChartHead">
        <h2 className="kicker">{t("combat.replay.arena")}</h2>
        <span className="cbArenaScale">{t("combat.replay.arenaGrid", { m: gridCm / 100 })}</span>
        {action}
      </div>
      <svg viewBox="0 0 100 100" className="cbArenaMap" role="img" aria-label={`${t("combat.replay.arena")} ${clock(time / 1000)}`}>
        <rect className="cbArenaFloor" width={100} height={100} rx={1} />
        {lines.map(([axis, at]) => axis === "x"
          ? <line key={"x" + at} className="cbArenaGrid" x1={at} x2={at} y1={0} y2={100} />
          : <line key={"y" + at} className="cbArenaGrid" y1={at} y2={at} x1={0} x2={100} />)}
        {pawns.map(({ track, boss, name, cls }) => {
          const { x, y } = spotAt(track.spots, time);
          const [left, top] = place(x, y, boss ? BOSS_R * 1.42 : PAWN_R);
          const dead = deadAt(track.dead, time);
          const on = track.actorId === selected;
          const icon = cls && art(cls);
          const className = `cbArenaPawn${boss ? " boss" : ""}${dead ? " dead" : ""}${on ? " on" : ""}${selected !== undefined && !on && !boss ? " dim" : ""}`;
          return (
            <g key={track.actorId} className={className} transform={`translate(${left} ${top})`} style={{ "--c": boss ? "var(--pm-red)" : classColor(cls!) } as CSSProperties}
              onClick={boss ? undefined : () => onSelect(track.actorId)}>
              <title>{dead ? `${name} · ${t("combat.replay.death")}` : name}</title>
              {boss ? <rect x={-BOSS_R} y={-BOSS_R} width={BOSS_R * 2} height={BOSS_R * 2} rx={0.4} transform="rotate(45)" /> : <circle r={PAWN_R} />}
              {dead ? <SkullIcon x={-1.3} y={-1.3} size={2.6} weight="fill" className="cbArenaSkull" />
                : icon ? <image href={icon} x={-1.5} y={-1.5} width={3} height={3} />
                : !boss && <text className="cbArenaInit" dy="0.35em">{CLASSES[cls!]?.[0]}</text>}
              {(on || (names && !boss)) && <text className="cbArenaName" y={-PAWN_R - 1}>{name}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
