import type { ListRow } from "./types";
import cat01 from "../../assets/pm/pets/Cat_01.webp";
import cat02 from "../../assets/pm/pets/Cat_02.webp";
import gumiho01 from "../../assets/pm/pets/Gumiho_01.webp";
import balloon01 from "../../assets/pm/pets/Balloon_01.webp";
import ghost01 from "../../assets/pm/pets/Ghost_01.webp";
import pumpkin01 from "../../assets/pm/pets/Pumpkin_01.webp";

// Special pets of the shop newer than the game data archive (Global 204): name, code and portrait from Aion2Data
// (client 2026.11.11), the pet ids in src/data/pet_ids.json, their Black Market items in src/data/pet_items.json.
// They join the archive's creature list until the archive has them (a code it has wins).
const PETS: [code: string, name: string, portrait: string][] = [
  ["Cat_01", "Babymeow", cat01],
  ["Cat_02", "Prissypaws", cat02],
  ["Gumiho_01", "Azure Flame Kumiho", gumiho01],
  ["Balloon_01", "Glossy Pink Puppy", balloon01],
  ["Ghost_01", "Little Ghost", ghost01],
  ["Pumpkin_01", "Pumpkin Carriage", pumpkin01],
];

const icon = (code: string) => `UT_Vehicle_Portrait_${code}`;

export const EXTRA_CREATURES: ListRow[] = PETS.map(([id, name]) => ({ id, name, grade: null, level: null, kind: "Special", icon: icon(id) }));

/** Portrait URLs by icon name, for useIcons. */
export const EXTRA_ICONS: Record<string, string> = Object.fromEntries(PETS.map(([code, , url]) => [icon(code), url]));

/** The archive's rows plus the pets it does not have yet. */
export const withExtraCreatures = (rows: ListRow[]) => {
  const have = new Set(rows.map((r) => r.id));
  return [...rows, ...EXTRA_CREATURES.filter((r) => !have.has(r.id))];
};
