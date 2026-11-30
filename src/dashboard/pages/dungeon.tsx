import { useState } from "react";
import { CalendarBlankIcon, CastleTurretIcon, CoinsIcon, CrownSimpleIcon, LockSimpleIcon, LockSimpleOpenIcon, ShieldChevronIcon, SkullIcon, UsersIcon } from "@phosphor-icons/react";
import type { Dungeon as DungeonRow, DungeonBoss, IconUrls } from "../../data/db/types";
import { activeId, readCharacters } from "../characters";
import type { T } from "../i18n";
import type { PageProps } from "./types";
import { DataState, EntryHead, EntryLink, GameIcon, gd, Nd, None, Section, TypePage, useGd, useIcons, type Open } from "./world/db";
import krao from "../../assets/dungeons/krao.webp";
import urugugu from "../../assets/dungeons/urugugu.webp";
import fire from "../../assets/dungeons/fire.webp";
import draupnir from "../../assets/dungeons/draupnir.webp";
import vakron from "../../assets/dungeons/vakron.webp";
import ferocious from "../../assets/dungeons/ferocious.webp";
import ludra from "../../assets/dungeons/ludra.webp";
import corroded from "../../assets/dungeons/corroded.webp";
import corrodedCoin from "../../assets/dungeons/corroded-coin.webp";
import "./organizer/organizer.css";
import "./world/world.css";

// Dungeon page: the dungeons out in EU as cards, one tab per mode (Exploration, Conquest, Hard, Transcendence, Raid).
// The card of any dungeon (opened from a card, the search or an item's sources
// through openEntry) still lists every version the archive holds.

const Mode = ["exploration", "conquest", "hard", "transcendence", "raid"] as const;
type Mode = (typeof Mode)[number];
const MODE_KEY = "pm.dungeon.mode";

// Art: in-game screenshots from the owner (src/assets/dungeons). Ids are the archive's
// Expedition entries: Exploration, Conquest and Hard (filed as a tier-less Conquest level, item level 2400-2600).
// players, kinah and cube are not in the archive: they come from the in-game Expedition window
// (Exploration tab, screenshots of 2026-10-12) and are shown on the Exploration cards only.
const EXPEDITIONS = [
  { name: "Krao Cave", art: krao, ids: ["600002", "600001", "600004"], players: "1-5", kinah: 15000, cube: 20 },
  { name: "Urugugu Canyon", art: urugugu, ids: ["600011", "600012", "600013"], players: "2-5", kinah: 18000, cube: 20 },
  { name: "Fire Temple", art: fire, ids: ["600021", "600022", "600023"], players: "1-5", kinah: 21000, cube: 30 },
  { name: "Draupnir", art: draupnir, ids: ["600031", "600032", "600033"], players: "1-5", kinah: 24000, cube: 40 },
  { name: "Vakron Sky Island", art: vakron, ids: ["600071", "600072", "600073"], players: "2-5", kinah: 30000, cube: 40 },
  { name: "Ferocious Horn Den", art: ferocious, ids: ["600091", "600092", "600093"], players: "1-5", kinah: 36000, cube: 40 },
];
const HARD_IDS = new Set(EXPEDITIONS.map((e) => e.ids[2]));
// Transcendence dungeons out in EU (the archive lists more that are not): Exploration, then the four Transcendence levels.
// No art yet, and none of the Exploration window's extras.
const TRANSCENDENCE = [
  { name: "Deus Research Base", ids: ["600051", "600053", "600055", "600058", "610052"] },
  { name: "Shattered Arkanis", ids: ["600061", "600063", "600065", "600068", "610062"] },
];
// The only raid out in EU. From the in-game window, 2026-11-17: Normal and Hard both Lv 45, 10 players,
// Final Boss Kill Count 1/1 (the archive says 2), cube 40; Hard (item level 3,000) is not in the archive.
const RAID = { name: "Abyssal Forge: Ludra", art: ludra, id: "600082", players: "10", entries: 1, cube: 40, hardItemLevel: 3000 };
const IDS = [...EXPEDITIONS.flatMap((e) => e.ids), ...TRANSCENDENCE.flatMap((d) => d.ids), RAID.id];
// Event Sanctuary, 2026-11-25 → 2026-12-16 (the owner's in-game window: Lv 45, item level 2,100, 10 players, Final Boss
// Kill Count x/7, 10,000 Corroded Coin once a week). The archive has a level 99 / 3,500 version of it, not this one: the
// card is written here and leaves on its own after the last day. Bosses from the game files (Aion2Data); reset Wednesday.
const EVENT_RAID_END = Date.parse("2026-12-17T00:00:00");
const EVENT_RAID = {
  id: "event-corroded",
  name: "Corroded Decontamination Facility",
  art: corroded,
  players: "10",
  entries: 7,
  coins: 10000,
  until: new Date(2026, 11, 16),
  rec: {
    dungeon: { minLevel: 45, itemLevel: 2100, resetDay: "Wednesday" },
    bosses: [{ name: "Black Blood Blatt" }, { name: "Terminator Bargott" }, { name: "Devouring Klawfly" }, { name: "Surveillance Device" }],
  },
};
// "Play Count x17, Odyle Energy Cube Kina Gain 20%": the same on every Exploration dungeon.
const RUNS = 17;
const CUBE_KINAH = 20;

/** The part of a dungeon record's data_json the cards read. */
type Rec = {
  dungeon: { minLevel?: number; itemLevel?: number; entries?: number; resetDay?: string };
  tierName?: string;
  transcendenceItemLevel?: number;
  bosses?: { name: string; level?: number }[];
  rewards?: { name: string; grade?: string; icon?: string }[];
};
const loadDungeons = () =>
  Promise.all(IDS.map((id) => gd.get("dungeon", id))).then((rs) =>
    Object.fromEntries(
      rs.flatMap((r) => {
        if (!r) return [];
        const d = r.data_json as Rec;
        // Transcendence keeps its item level outside `dungeon`.
        return [[r.id, d.transcendenceItemLevel == null ? d : { ...d, dungeon: { ...d.dungeon, itemLevel: d.transcendenceItemLevel } }]];
      }),
    ) as Record<string, Rec | undefined>,
  );

/** A further level of the same dungeon, shown as a lock line under the card. */
type Level = { label?: string; itemLevel?: number; bossLv?: number };
type Card = {
  id: string;
  name: string;
  art?: string;
  rec: Rec;
  badge?: string;
  players?: string;
  kinah?: number;
  cube?: number;
  entries?: number;
  levels?: Level[];
  /** An event card: written here, not in the archive (no dungeon card to open), shown until that day. */
  until?: Date;
  /** Corroded Coin of the event, once a week. */
  coins?: number;
};

const byItemLevel = (a: Card, b: Card) => (a.rec.dungeon.itemLevel ?? 0) - (b.rec.dungeon.itemLevel ?? 0);

function cardsFor(mode: Mode, recs: Record<string, Rec | undefined>, t: T): Card[] {
  const card = (c: Omit<Card, "rec">) => (recs[c.id] ? [{ ...c, rec: recs[c.id]! }] : []);
  switch (mode) {
    case "exploration":
      return [
        ...EXPEDITIONS.flatMap(({ ids, ...e }) => card({ ...e, id: ids[0] })),
        ...TRANSCENDENCE.flatMap((d) => card({ id: d.ids[0], name: d.name })),
      ];
    // Conquest and Hard in the game's order: by item level (Krao, Draupnir, Urugugu, Vakron, Fire, Horn Den).
    case "conquest":
    case "hard":
      return EXPEDITIONS.flatMap((e) => card({ id: e.ids[mode === "conquest" ? 1 : 2], name: e.name, art: e.art })).sort(byItemLevel);
    case "transcendence":
      return TRANSCENDENCE.flatMap((d) =>
        card({
          id: d.ids[1],
          name: d.name,
          levels: d.ids.slice(2).flatMap((id) => (recs[id] ? [{ itemLevel: recs[id]!.dungeon.itemLevel, bossLv: recs[id]!.bosses?.[0]?.level }] : [])),
        }),
      );
    case "raid":
      return [
        ...card({
          id: RAID.id,
          name: RAID.name,
          art: RAID.art,
          badge: t("world.dungeon.normal"),
          players: RAID.players,
          cube: RAID.cube,
          entries: RAID.entries,
          levels: [{ label: t("world.dungeon.hard"), itemLevel: RAID.hardItemLevel }],
        }),
        ...(Date.now() < EVENT_RAID_END ? [{ ...EVENT_RAID, badge: t("world.dungeon.event") }] : []),
      ];
  }
}

export default function DungeonPage({ t, lang, go, setHeader, settings }: PageProps) {
  // The active character's item level as the game last showed it (CaptureSync): it unlocks what it reaches.
  const chars = readCharacters(settings);
  const char = chars.find((c) => c.id === activeId(settings, chars));
  return (
    <TypePage
      t={t}
      go={go}
      setHeader={setHeader}
      category="dungeon"
      title={t("world.dungeon.title")}
      list={(open) => <Dungeons t={t} lang={lang} open={open} name={char?.name} gs={char?.gs} />}
      card={(id, open) => <DungeonDetail t={t} lang={lang} id={id} open={open} />}
    />
  );
}

function Dungeons({ t, lang, open, name, gs }: { t: T; lang: string; open: Open; name?: string; gs?: number }) {
  const [mode, setMode] = useState<Mode>(() => Mode.find((m) => m === sessionStorage.getItem(MODE_KEY)) ?? "exploration");
  const recs = useGd(loadDungeons, "dungeonCards");
  const cards = recs.data ? cardsFor(mode, recs.data, t) : undefined;
  const icons = useIcons(cards?.flatMap((c) => c.rec.rewards?.map((r) => r.icon) ?? []) ?? []);
  const pick = (m: Mode) => {
    sessionStorage.setItem(MODE_KEY, m);
    setMode(m);
  };
  return (
    <>
      <div className="orgTabs" role="tablist" aria-label={t("world.dungeon.title")}>
        {Mode.map((m) => (
          <button key={m} id={`dg-${m}`} type="button" role="tab" aria-selected={m === mode} aria-controls="dg-panel" className={`orgTab dgTab ${m}`} onClick={() => pick(m)}>
            {t(`world.dungeon.${m}`)}
          </button>
        ))}
      </div>
      <div id="dg-panel" role="tabpanel" aria-labelledby={`dg-${mode}`}>
        <p className="dgText" style={{ marginBottom: 12 }}>
          <ShieldChevronIcon aria-hidden="true" />
          {gs != null && name ? t("world.dungeon.yourGs", { name, n: gs.toLocaleString(lang) }) : t("world.dungeon.gsHint")}
        </p>
        {!cards ? (
          <DataState t={t} error={recs.error} retry={recs.retry} />
        ) : !cards.length ? (
          <None>{t("world.db.none")}</None>
        ) : (
          <div className="dgGrid">
            {cards.map((c) => (
              <DungeonTile key={c.id} t={t} lang={lang} card={c} explore={mode === "exploration"} icons={icons} gs={gs} open={() => open("dungeon", c.id)} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function DungeonTile({ t, lang, card, explore, icons, gs, open }: { t: T; lang: string; card: Card; explore: boolean; icons: IconUrls; gs?: number; open: () => void }) {
  const { rec } = card;
  const d = rec.dungeon;
  const entries = card.entries ?? d.entries;
  const num = (n: number) => n.toLocaleString(lang);
  const tier = rec.tierName?.match(/\d+/)?.[0];
  const badge = card.badge ?? (tier && t("world.dungeon.tier", { n: tier }));
  const bossLv = rec.bosses?.[0]?.level;
  // Item level still missing for a requirement: 0 = reached, undefined = item level not known.
  const short = (need?: number) => (gs == null || need == null ? undefined : Math.max(0, need - gs));
  const cardShort = short(d.itemLevel);
  // Opens (and loses the Conquest red) only once the character's item level reaches it; unknown item level = locked.
  const unlocked = cardShort === 0;
  const ilvl = (n: number) => (
    <>
      <ShieldChevronIcon aria-hidden="true" />
      <span className="srOnly">{t("world.dungeon.itemLevel")}</span>
      <span className="mono">{num(n)}</span>
    </>
  );
  return (
    <article className={`dgCard${unlocked ? "" : explore ? " locked" : " conquest locked"}`}>
      {card.art && <img className="dgArt" src={card.art} alt="" />}
      {badge && <span className="dgTier">{badge}</span>}
      <div className="dgBody">
        <h3 className="dgName">
          {unlocked && !card.until ? (
            <button type="button" onClick={open}>
              {card.name}
            </button>
          ) : (
            card.name
          )}
        </h3>
        <ul className="dgChips">
          {d.minLevel != null && <li className="mono">{t("world.db.lv", { n: d.minLevel })}</li>}
          {d.itemLevel != null && <li title={t("world.dungeon.itemLevel")}>{ilvl(d.itemLevel)}</li>}
          {card.players && (
            <li>
              <UsersIcon aria-hidden="true" />
              {t("world.dungeon.players", { n: card.players })}
            </li>
          )}
          {!explore && entries != null && (
            <li>
              <CalendarBlankIcon aria-hidden="true" />
              {t("world.dungeon.perWeek", { n: entries })}
            </li>
          )}
          {!explore && d.resetDay && <li>{t("world.dungeon.resetOn", { day: t(`world.day.${d.resetDay}`) })}</li>}
        </ul>

        {card.kinah != null && (
          <div>
            <h4 className="wLabel dgLabel">{t("world.dungeon.weeklyReward")}</h4>
            <p className="dgText">{t("world.dungeon.cubeKina", { n: RUNS, p: CUBE_KINAH })}</p>
            <p className="dgText dgKinah">
              {t("world.dungeon.allBosses")}
              <span>
                <CoinsIcon aria-hidden="true" />
                <span className="mono">{num(card.kinah)}</span> {t("world.currency.gold")}
              </span>
            </p>
          </div>
        )}

        {card.coins != null && (
          <div>
            <h4 className="wLabel dgLabel">{t("world.dungeon.weeklyReward")}</h4>
            <p className="dgText dgKinah">
              <img src={corrodedCoin} alt="" width={20} height={20} />
              {t("world.dungeon.coinsOnce", { n: num(card.coins) })}
            </p>
          </div>
        )}

        {card.until && (
          <p className="dgText">
            <CalendarBlankIcon aria-hidden="true" />
            {t("world.dungeon.eventUntil", { date: card.until.toLocaleDateString(lang, { day: "numeric", month: "long" }) })}
          </p>
        )}

        {!!rec.rewards?.length && (
          <div>
            <h4 className="wLabel dgLabel">
              {t("world.dungeon.cubeReward")}
              {card.cube != null && <span className="mono">{card.cube}</span>}
            </h4>
            <ul className="dgLoot">
              {rec.rewards.map((r) => (
                <li key={r.name} title={r.name}>
                  <GameIcon url={r.icon ? icons[r.icon] : undefined} grade={r.grade} size={32} />
                  <span className="srOnly">{r.name}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!!rec.bosses?.length && (
          <p className="dgText dgMuted">
            <SkullIcon aria-hidden="true" />
            <span className="srOnly">{t("world.dungeon.bosses")}: </span>
            {rec.bosses.map((b) => b.name).join(", ")}
            {bossLv != null && <span className="mono"> {t("world.db.lv", { n: bossLv })}</span>}
          </p>
        )}

        {!unlocked && (
          <p className="dgText dgLocked">
            <LockSimpleIcon aria-hidden="true" />
            {cardShort ? t("world.dungeon.missing", { n: num(cardShort) }) : t("world.dungeon.locked")}
          </p>
        )}

        {card.levels?.map((l, i) => {
          const levelShort = short(l.itemLevel);
          return (
            <p key={i} className="dgText dgLocked">
              {levelShort === 0 ? <LockSimpleOpenIcon aria-hidden="true" /> : <LockSimpleIcon aria-hidden="true" />}
              {l.label && <span>{l.label} ·</span>}
              {t(levelShort === 0 ? "world.dungeon.unlocked" : "world.dungeon.locked")}
              {!!levelShort && <span>· {t("world.dungeon.missing", { n: num(levelShort) })}</span>}
              {l.itemLevel != null && <span className="dgLockedVal">{ilvl(l.itemLevel)}</span>}
              {l.bossLv != null && <span className="mono">{t("world.db.lv", { n: l.bossLv })}</span>}
            </p>
          );
        })}
      </div>
    </article>
  );
}

/** A dungeon's own card: every version of its name the archive lists. */
function DungeonDetail({ t, lang, id, open }: { t: T; lang: string; id: string; open: Open }) {
  const data = useGd(gd.dungeons, "dungeons");
  return data.data ? <DungeonCard t={t} lang={lang} data={data.data} id={id} open={open} /> : <DataState t={t} error={data.error} retry={data.retry} />;
}

type Data = { dungeons: DungeonRow[]; bosses: DungeonBoss[] };
const groupKey = (d: DungeonRow) => d.name ?? d.dungeon_id;

function DungeonCard({ t, lang, data, id, open }: { t: T; lang: string; data: Data; id: string; open: Open }) {
  const picked = data.dungeons.find((d) => d.dungeon_id === id);
  const rec = useGd(() => gd.get("dungeon", id), id);
  // Transcendence levels have no item level in the dungeons table, only in their records (as on the cards).
  const recs = useGd(loadDungeons, "dungeonCards");
  if (!picked)
    return (
      <section className="card">
        <None>{t("world.db.missing")}</None>
      </section>
    );
  const entries = data.dungeons.filter((d) => groupKey(d) === groupKey(picked));
  const description = (rec.data?.data_json as { description?: string } | undefined)?.description;
  // The archive files Hard as a tier-less level with the Conquest tier name: name it.
  const variant = (d: DungeonRow) => [HARD_IDS.has(d.dungeon_id) ? t("world.dungeon.hard") : (d.tier_name ?? d.tier), d.type_label].filter(Boolean).join(" · ") || d.dungeon_id;

  return (
    <div className="wStack">
      <section className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        <EntryHead name={picked.name ?? picked.dungeon_id} sub={[picked.type_label, picked.location_name].filter(Boolean).join(" · ")} glyph={<CastleTurretIcon />} />
        {description && <div style={{ color: "var(--pm-t2)", whiteSpace: "pre-line", lineHeight: 1.55, maxWidth: "75ch" }}>{description}</div>}
      </section>
      <Section title={t("world.dungeon.entries", { n: entries.length })}>
        <div className="wTableWrap">
          <table className="wTable">
            <thead>
              <tr>
                <th scope="col">{t("world.dungeon.variant")}</th>
                <th scope="col">{t("world.dungeon.minLevel")}</th>
                <th scope="col">{t("world.dungeon.itemLevel")}</th>
                <th scope="col">{t("world.dungeon.weekly")}</th>
                <th scope="col">{t("world.dungeon.reset")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((d) => (
                <tr key={d.dungeon_id} aria-current={d.dungeon_id === id || undefined}>
                  <td style={{ fontFamily: "inherit", color: d.dungeon_id === id ? "var(--pm-t1)" : "var(--pm-t2)" }}>{variant(d)}</td>
                  <td>
                    <Nd t={t} lang={lang} value={d.min_level} />
                  </td>
                  <td>
                    <Nd t={t} lang={lang} value={d.item_level ?? recs.data?.[d.dungeon_id]?.dungeon.itemLevel} />
                  </td>
                  <td>
                    <Nd t={t} lang={lang} value={d.entries} />
                  </td>
                  <td style={{ fontFamily: "inherit" }}>{d.reset_day ? t(`world.day.${d.reset_day}`) : <span className="wNd">{t("world.db.nd")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title={t("world.dungeon.bosses")}>
        {entries.every((d) => !data.bosses.some((b) => b.dungeon_id === d.dungeon_id)) ? (
          <None>{t("world.dungeon.noBosses")}</None>
        ) : (
          entries.map((d) => {
            const bosses = data.bosses.filter((b) => b.dungeon_id === d.dungeon_id);
            if (!bosses.length) return null;
            return (
              <div key={d.dungeon_id} style={{ marginBottom: 10 }}>
                {entries.length > 1 && <h4 className="wLabel">{variant(d)}</h4>}
                {bosses.map((b) => (
                  <EntryLink
                    key={b.boss_index}
                    glyph={b.final ? <CrownSimpleIcon /> : <SkullIcon />}
                    name={b.name ?? "?"}
                    onOpen={b.monster_id ? () => open("monster", b.monster_id!) : undefined}
                    aside={<>{b.final ? `${t("world.dungeon.final")} · ` : ""}{b.level != null ? t("world.db.lv", { n: b.level }) : t("world.db.nd")}</>}
                  />
                ))}
              </div>
            );
          })
        )}
      </Section>
    </div>
  );
}
