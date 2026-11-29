// Where each pet (creature) comes from, for the Map's pet list and the Black Market panel: the instances whose
// bosses give it, the world maps where its monsters live (Elyos side, Asmodian side, Abyss) and whether they are
// named bosses (miniboss) or elites. Writes src/data/map/pet_sources.json:
//   { <code>: { rank?: "hero" | "elite", where: (["instance", name, type, map ids] | ["world", name, "L" | "D" | "A"])[] } }
// Run:
//   node scripts/build-pet-sources.mjs [path/to/gamedata.sqlite]
// (default: %APPDATA%/com.letrionlabs.powermeter/gamedata/gamedata.sqlite, opened read-only).
//
// Sources, both already used by the app:
// - the game data archive (dataset global_204): monsters linked to their pet by portrait
//   (UT_Vehicle_Portrait_<code>), their subType (HeroMonster = named boss, EliteMonster), locations and regions,
//   the maps (name, race), the dungeons and their bosses (by monster id or by name);
// - the Taiwan v105 datamine (tools/datamine/import/csv/tw_105, local and gitignored): the pet ↔ monster link
//   (src/data/map/points.json, scripts/build-map-points.mjs) and the monsters' map ids (map_points.csv), which also
//   cover Eltnen, Morheim and Middle Reshanta, maps with no tiles here.
// A pet none of them places (events, shops, monsters with no location) gets no entry: shown as "source unknown",
// never guessed.
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const CSV = join(ROOT, "tools/datamine/import/csv/tw_105/map_points.csv");
const OUT = join(ROOT, "src/data/map/pet_sources.json");
const DB =
  process.argv[2] ??
  (process.env.APPDATA && join(process.env.APPDATA, "com.letrionlabs.powermeter/gamedata/gamedata.sqlite"));
if (!DB) throw new Error("Pass the path of gamedata.sqlite (no APPDATA to find it)");

const codes = [...new Set(Object.values(JSON.parse(readFileSync(join(ROOT, "src/data/pet_ids.json"), "utf8"))))].sort();
const points = JSON.parse(readFileSync(join(ROOT, "src/data/map/points.json"), "utf8"));

const db = new DatabaseSync(DB, { readOnly: true });
const G = "dataset_id = 'global_204'";
const rows = (sql) => db.prepare(sql).all();

const maps = new Map(rows(`SELECT map_id, name, kind, race FROM maps WHERE ${G}`).map((m) => [m.map_id, m]));
const dungeons = new Map(rows(`SELECT dungeon_id, name, type_label FROM dungeons WHERE ${G}`).map((d) => [d.dungeon_id, d]));
// Boss → dungeons, by monster id where the archive has it (15 of 79), else by name.
const bossById = new Map();
const bossByName = new Map();
for (const b of rows(`SELECT dungeon_id, monster_id, name FROM dungeon_bosses WHERE ${G}`)) {
  if (b.monster_id) (bossById.get(b.monster_id) ?? bossById.set(b.monster_id, new Set()).get(b.monster_id)).add(b.dungeon_id);
  if (b.name) (bossByName.get(b.name) ?? bossByName.set(b.name, new Set()).get(b.name)).add(b.dungeon_id);
}
// A dungeon named after its boss ("Gatekeeper Pinopi", "Furious Feruk": the Nightmare ones).
const dungeonByName = new Map();
for (const d of dungeons.values()) (dungeonByName.get(d.name) ?? dungeonByName.set(d.name, new Set()).get(d.name)).add(d.dungeon_id);

const creatureName = new Map(
  rows(`SELECT data_json FROM records WHERE category = 'creature' AND ${G}`).map(({ data_json }) => {
    const c = JSON.parse(data_json).creature;
    return [c.code, c.name];
  }),
);

/** Monster id → { name, sub, maps: Set<map id> } */
const monsters = new Map();
const monster = (id) => monsters.get(id) ?? monsters.set(id, { name: undefined, sub: undefined, maps: new Set() }).get(id);
/** Pet code → monster ids */
const petMonsters = new Map(codes.map((c) => [c, new Set()]));

for (const { data_json } of rows(`SELECT data_json FROM records WHERE category = 'monster' AND ${G}`)) {
  const j = JSON.parse(data_json);
  const id = String(j.monster.id);
  const m = monster(id);
  m.name = j.monster.name;
  m.sub = j.monster.subType;
  for (const l of j.locations ?? []) m.maps.add(String(l.id));
  const code = (j.monster.portrait ?? "").replace("UT_Vehicle_Portrait_", "");
  petMonsters.get(code)?.add(id);
}
for (const r of rows(`SELECT monster_id, map_id FROM monster_regions WHERE ${G}`)) monster(r.monster_id).maps.add(r.map_id);
for (const [code, list] of Object.entries(points.pets))
  for (const [id, name] of list) {
    petMonsters.get(code)?.add(String(id));
    monster(String(id)).name ??= name;
  }

// TW spawns: monster id → map ids (the TW ids of the world and Abyss maps are the archive's).
const lines = createInterface({ input: createReadStream(CSV, "utf8"), crlfDelay: Infinity });
let header;
for await (const line of lines) {
  const cols = line.replace(/^﻿/, "").split(",", 6);
  if (!header) {
    header = cols;
    continue;
  }
  if (cols[header.indexOf("category")] !== "monster") continue;
  const id = cols[header.indexOf("entity_id")];
  if (monsters.has(id)) monsters.get(id).maps.add(cols[header.indexOf("map_id")]);
}

// "L" Elyos side, "D" Asmodian side, "A" Abyss.
const side = (m) => (m.kind === "Abyss" ? "A" : m.race === "Light" ? "L" : m.race === "Dark" ? "D" : undefined);
const RANK = { HeroMonster: "hero", EliteMonster: "elite" };

const out = {};
for (const code of codes) {
  const dungeonIds = new Set();
  const world = new Map(); // map name → side
  let rank;
  for (const id of petMonsters.get(code)) {
    const m = monsters.get(id);
    for (const d of [...(bossById.get(id) ?? []), ...(bossByName.get(m.name) ?? [])]) dungeonIds.add(d);
    for (const mapId of m.maps) {
      const map = maps.get(mapId);
      if (map && (map.kind === "World" || map.kind === "Abyss") && side(map)) world.set(map.name, side(map));
    }
    const r = RANK[m.sub];
    if (r === "hero" || (r === "elite" && !rank)) rank = r;
  }
  for (const d of dungeonByName.get(creatureName.get(code)) ?? []) dungeonIds.add(d);
  // One row per instance name: Draupnir's three tiers are one place. Its ids are the map ids of the zone load
  // (`21 36`, packets_20261124_022543: 600004 inside Krao Cave), so the Map tells the instance you are in.
  const instances = new Map();
  for (const d of dungeonIds) {
    const { name, type_label } = dungeons.get(d);
    (instances.get(name) ?? instances.set(name, { type: type_label, ids: [] }).get(name)).ids.push(Number(d));
  }
  const where = [
    ...[...instances].sort().map(([name, { type, ids }]) => ["instance", name, type, ids.sort((a, b) => a - b)]),
    ...[...world].sort().map(([name, s]) => ["world", name, s]),
  ];
  if (where.length || rank) out[code] = rank ? { rank, where } : { where };
}

writeFileSync(OUT, JSON.stringify(out) + "\n");
const placed = Object.values(out).filter((p) => p.where.length).length;
console.log(`${OUT}: ${placed} of ${codes.length} pets placed, ${codes.length - placed} unknown`);
