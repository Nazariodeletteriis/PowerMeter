import { invoke } from "@tauri-apps/api/core";
import type { T } from "../../i18n";
import PET_SOURCES from "../../../data/map/pet_sources.json";

// Gathering nodes and pet monsters on the map (scripts/build-map-points.mjs, Taiwan v105 datamine).
// Loaded on demand: 300 KB that only the map and the pets' location need.

/** monster id, English Global name, level. */
export type PetMonster = [id: number, name: string, level: number | null];
/** A gathering resource: key (Global item Material_Gather_<key>_f, icon file), English Global name, group. */
export type GatherResource = [key: string, name: string, group: string];
export type MapPoints = {
  /** Gathering groups, in panel order (world.layer.<group> labels them). */
  groups: string[];
  /** By group, then name. The name is the game's, never translated. */
  resources: GatherResource[];
  /** Creature code → the monsters that give it. */
  pets: Record<string, PetMonster[]>;
  /** Flat [resource index | monster id, x, y, ...] in map pixels. */
  maps: Record<string, { gather: number[]; monsters: number[] }>;
};

let loading: Promise<MapPoints> | undefined;
export const loadPoints = () => (loading ??= import("../../../data/map/points.json").then((m) => m.default as unknown as MapPoints));

// Game icon of each resource (src/assets/pm/map/<key>.png, from the datamine).
const GATHER = import.meta.glob<string>("../../../assets/pm/map/*.png", { eager: true, import: "default" });
export const gatherIcon = (key: string) => GATHER[`../../../assets/pm/map/${key}.png`];

/** Spots of a pet's monsters per map: map id → [monster id, x, y][]. */
export function petSpots(points: MapPoints, code: string) {
  const ids = new Set((points.pets[code] ?? []).map(([id]) => id));
  const out: Record<string, [number, number, number][]> = {};
  for (const [map, { monsters }] of Object.entries(points.maps))
    for (let i = 0; i < monsters.length; i += 3) if (ids.has(monsters[i])) (out[map] ??= []).push([monsters[i], monsters[i + 1], monsters[i + 2]]);
  return out;
}

/**
 * Where each pet comes from (scripts/build-pet-sources.mjs): the instances whose bosses give it (map ids of their
 * versions), the world maps of its monsters by side (L Elyos, D Asmodian, A Abyss), and whether they are named
 * bosses (hero) or elites. A pet with no entry: source unknown (events, shops), never guessed.
 */
type PetWhere = ["instance", name: string, type: string, maps: number[]] | ["world", name: string, side: "L" | "D" | "A"];
type PetSource = { rank?: "hero" | "elite"; where: PetWhere[] };
const SOURCES = PET_SOURCES as unknown as Record<string, PetSource>;

/** This source is the instance whose versions include the map id (get_player_position `map`). */
const isInstanceOf = (w: PetWhere, mapId: number | null | undefined) => mapId != null && w[0] === "instance" && w[3].includes(mapId);

/** The instance of this map id, if any. */
export function instanceAt(mapId: number | null | undefined) {
  for (const { where } of Object.values(SOURCES)) for (const w of where) if (isInstanceOf(w, mapId)) return w[1];
  return undefined;
}

// The Special family (Aion2Data, 13 pets): sold only in the cash shop at 16.99 €, but Wandering Merchant Lugi, bought
// for 3,600 Shugo tokens (the owner, 2026-11-30).
const SHUGO_PET = "ShugoBeast_02";
const SHOP_PETS = new Set(["BlackDragon_01", "ShugoBeast_01", "Pagati_01", "Rabbit_01", "Hamster_01", "Showcase_01", "Cat_01", "Cat_02", "Gumiho_01", "Balloon_01", "Ghost_01", "Pumpkin_01"]);

/**
 * A pet's source as text: its rank (Miniboss, Elite), one line per instance, one per side with its maps; `here`: it
 * drops in the instance of `mapId`. Names, maps and instance types are the game's, never translated.
 */
export function petSource(t: T, code: string, mapId?: number | null) {
  if (code === SHUGO_PET) return { lines: [t("world.petSrc.shugo", { n: 3600 })], here: false };
  if (SHOP_PETS.has(code)) return { lines: [t("world.petSrc.shop", { price: "16,99 €" })], here: false };
  const src = SOURCES[code];
  if (!src) return { lines: [t("world.petSrc.unknown")], here: false };
  const lines: string[] = [];
  const sides: Record<string, string[]> = {};
  for (const w of src.where)
    if (w[0] === "instance") lines.push(t("world.petSrc.instance", { name: w[1], type: w[2] }));
    else (sides[w[2]] ??= []).push(w[1]);
  for (const side of ["L", "D", "A"]) if (sides[side]) lines.push(t(`world.petSrc.${side}`, { maps: sides[side].join(", ") }));
  return {
    rank: src.rank && t(`world.petSrc.${src.rank}`),
    lines,
    here: src.where.some((w) => isInstanceOf(w, mapId)),
  };
}

/**
 * "Show this pet on the map", from any window: the Map window reads it when it opens, or through the
 * storage event when it is already open (windows of the app share localStorage), then removes it.
 */
export const MAP_FOCUS_KEY = "pm.map.focus";
export type PetFocus = { pet: string; char?: string };
export function showOnMap(focus: PetFocus) {
  localStorage.setItem(MAP_FOCUS_KEY, JSON.stringify(focus));
  return invoke("open_map_window");
}
export function takeMapFocus(raw = localStorage.getItem(MAP_FOCUS_KEY)): PetFocus | undefined {
  if (!raw) return undefined;
  localStorage.removeItem(MAP_FOCUS_KEY);
  try {
    const v = JSON.parse(raw);
    return typeof v?.pet === "string" ? { pet: v.pet, char: typeof v.char === "string" ? v.char : undefined } : undefined;
  } catch {
    return undefined; // hand-edited
  }
}
