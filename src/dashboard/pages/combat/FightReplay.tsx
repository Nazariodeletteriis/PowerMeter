import { useEffect, useMemo, useRef, useState } from "react";
import { PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon } from "@phosphor-icons/react";
import type { T } from "../../i18n";
import { fmt } from "../../ui";
import { Av, Chart, classColor, clock, path, playerName, type FightRecord, type FightRow } from "./parts";
import { buildFightReplay, replayCountAt, replayDamageSeries } from "./replay";

const SPEEDS = [0.5, 1, 2, 4];
const FEED_SIZE = 20;
const preciseTime = (atMs: number) => clock(atMs / 1000) + "." + String(atMs % 1000).padStart(3, "0");

export default function FightReplay({ record, players, t, lang }: { record: FightRecord; players: FightRow[]; t: T; lang: string }) {
  const replay = useMemo(() => buildFightReplay(record), [record]);
  const { durationMs } = replay;
  const [time, setTime] = useState(0);
  const position = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState<number>();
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

  if (!replay.events.length) return <p className="card cbReplayEmpty">{t("combat.replay.noEvents")}</p>;

  const seen = replayCountAt(events, time);
  const previous = events[replayCountAt(events, Math.ceil(time) - 1) - 1];
  const next = events[seen];
  const recent = events.slice(Math.max(0, seen - FEED_SIZE), seen).reverse();
  const fraction = (atMs: number) => (100 * atMs / Math.max(1, durationMs)) + "%";
  const elapsed = clock(time / 1000) + " / " + clock(durationMs / 1000);

  return (
    <div className="cbReplay">
      <section className="card cbReplaySection" aria-label={t("combat.tab.replay")}>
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
        <Chart lines={series} sel="replay" label={t("combat.dpsOverTime")} style={{ height: 150, cursor: "crosshair" }}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            if (box.width) seek(((event.clientX - box.left) / box.width) * durationMs);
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
      </section>

      <div className="cbReplayPanels">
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
                {participants.map((row) => {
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
