import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { SaveSetting, Settings } from "./App";
import { ACTIVE_KEY, findCharacter, newId, readCharacters, saveCharacters } from "./characters";
import PET_IDS from "../data/pet_ids.json";
import { GAME_SLOTS, petsFromGame, type PetEffect } from "./pages/characters/calc";
import { BAR_SLOTS, CAPTURED_BAR_KEY, CAPTURED_DAEV_KEY, CAPTURED_GEAR_KEY, CAPTURED_PETS_KEY, readCapturedBar, readCapturedDaev, readCapturedGear, readPets, setMem } from "./pages/characters/shared";
import { GAME_SKILLS } from "./skills";
import { usePoll } from "./usePoll";

/** Shape of get_captured_character (src-tauri/src/capture/equip_parser.rs). */
type Captured = {
  owner: string | null;
  /** With the item level the game shows and the item's options; stat null = an id not identified yet. */
  equipment: {
    slot: number;
    itemId: number;
    enchant: number;
    level?: number | null;
    bonus?: { id: number; stat: string | null; value: number }[];
    manastones?: { itemId: number; id: number; stat: string | null; tier: number }[];
  }[];
  /** Row 0 is skillId, rows 1-3 the chain (0 = empty). */
  skillbar: { bar: number; slot: number; skillId: number; chain: number[] }[];
  daevanion: number[];
  gearScore: number | null;
  /** The game's best (or the roster's figure, see equip_parser.rs); the character keeps the current one. */
  combatPower: number | null;
  combatPowerNow: number | null;
  /** Pet collection, TW pet ids (src/data/pet_ids.json maps them to creature codes). */
  pets: { id: number; lvl: number; exp: number }[];
  /** Owned effects (genus insight), raw values: every stat the parser maps is a flat one. */
  petEffects?: { stat: string; value: number }[];
};
const load = () => invoke<Captured>("get_captured_character");

/**
 * Copies what the game shows into the dashboard, without asking: the skill bar into the Skill Planner's quick
 * bars of its class, the worn equipment (game item ids) into the Builder's current gear of the character being
 * played. Equipment goes only to a character already in the roster (AutoCharacter asks to create a missing one),
 * and only to the one the game says wears it (`owner`): on a character switch the new inventory comes a few
 * seconds before the new name, and the name in use then is still the previous character's.
 */
export function CaptureSync({ settings, save, onError }: { settings: Settings; save: SaveSetting; onError: (e: unknown) => void }) {
  const data = usePoll(load, 3000).data;
  const owner = data?.owner?.trim();
  const char = owner ? findCharacter(readCharacters(settings), owner) : undefined;
  const bar = data?.skillbar;
  const key = JSON.stringify(bar ?? []);
  useEffect(() => {
    if (!bar?.length) return;
    // Every row of every set, at its place in the game's bar window. Skills missing from our list are left out;
    // skills of another class mean a bar we misread: leave it.
    const cells = bar.flatMap((b) =>
      [b.skillId, ...b.chain].flatMap((id, row) => {
        const s = GAME_SKILLS.find((x) => x.id === String(id));
        const c = BAR_SLOTS.indexOf(b.slot);
        return s && c >= 0 ? [{ set: b.bar, row, c, s }] : [];
      }),
    );
    const cls = cells[0]?.s.class;
    if (!cls || cells.some((x) => x.s.class !== cls)) return;
    // The planner shows the first set; its rows run top to bottom above the keys, so the game's row 0 is its last.
    const first = Math.min(...cells.map((x) => x.set));
    setMem(`skBar:${cls}`, Object.fromEntries(cells.filter((x) => x.set === first).map((x) => [`${3 - x.row},${x.c}`, x.s.id])));
    // The Builder shows it per character: only when the bar is of the class the game says you play.
    const all = readCapturedBar(settings[CAPTURED_BAR_KEY]);
    const grid = Object.fromEntries(cells.map((x) => [`${x.set},${x.row},${x.c}`, x.s.id]));
    if (char?.cls === cls && JSON.stringify(all[char.id]) !== JSON.stringify(grid)) save(CAPTURED_BAR_KEY, JSON.stringify({ ...all, [char.id]: grid })).catch(onError);
  }, [key, char?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // A character the roster does not have yet is added by itself, once the game has said its name and its skill bar
  // its class (AutoCharacter then makes it the active one).
  const barClass = (() => {
    const classes = new Set((bar ?? []).map((b) => GAME_SKILLS.find((x) => x.id === String(b.skillId))?.class).filter(Boolean));
    return classes.size === 1 ? [...classes][0] : undefined;
  })();
  useEffect(() => {
    if (!owner || char || !barClass) return;
    const list = readCharacters(settings);
    if (findCharacter(list, owner)) return;
    saveCharacters(save, [...list, { id: newId(), name: owner, cls: barClass, region: settings["pm.region"] || "global-eu" }]).catch(onError);
  }, [owner, !!char, barClass]); // eslint-disable-line react-hooks/exhaustive-deps

  // A guard (1150xxxxx) on a slot number not seen yet still is the off-hand (a Ranger's guard went missing, no log yet).
  // Arcana (game slots 41-45 in the same order) by their id: 810 + type digit (1 Grail ... 5 Mirror).
  const ARCANA = ["ArcanaGrail", "ArcanaParchment", "ArcanaCompass", "ArcanaBell", "ArcanaMirror"];
  const slotOf = (e: { slot: number; itemId: number }) => {
    const id = String(e.itemId);
    const arcana = /^810([1-5])/.exec(id);
    return arcana ? ARCANA[Number(arcana[1]) - 1] : GAME_SLOTS[e.slot] ?? (id.startsWith("1150") ? "offhand" : undefined);
  };
  const statOf = (s: { id: number; stat: string | null }) => s.stat ?? `#${s.id}`;
  const gear = Object.fromEntries(
    (data?.equipment ?? []).flatMap((e) => {
      const s = slotOf(e);
      if (!s) return [];
      const bonus = (e.bonus ?? []).map((b) => [statOf(b), b.value]);
      const stones = (e.manastones ?? []).map((m) => [statOf(m), m.tier]);
      return [[s, { id: String(e.itemId), enh: e.enchant, ...(e.level ? { lvl: e.level } : {}), ...(bonus.length ? { bonus } : {}), ...(stones.length ? { stones } : {}) }]];
    }),
  );
  const all = readCapturedGear(settings[CAPTURED_GEAR_KEY]);
  const changed = !!char && Object.keys(gear).length > 0 && JSON.stringify(all[char.id]) !== JSON.stringify(gear);
  useEffect(() => {
    if (changed) save(CAPTURED_GEAR_KEY, JSON.stringify({ ...all, [char!.id]: gear })).catch(onError);
  }, [changed, char?.id, JSON.stringify(gear)]); // eslint-disable-line react-hooks/exhaustive-deps

  // Daevanion nodes taken, sent at login with the inventory: same owner rule as the gear.
  const daev = data?.daevanion ?? [];
  const daevAll = readCapturedDaev(settings[CAPTURED_DAEV_KEY]);
  const daevChanged = !!char && daev.length > 0 && JSON.stringify(daevAll[char.id]) !== JSON.stringify(daev);
  useEffect(() => {
    if (daevChanged) save(CAPTURED_DAEV_KEY, JSON.stringify({ ...daevAll, [char!.id]: daev })).catch(onError);
  }, [daevChanged, char?.id, JSON.stringify(daev)]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pet collection and its owned effects, sent at login after the inventory: same owner rule. No effects read
  // (an older capture): the ones already kept stay.
  // The game says who you play only at login and on a zone load: a meter (re)started in game, inside a rift for an hour,
  // never learns it, and the kills were neither seeded nor kept (the map's pets stayed at old counts, MAX ones too).
  // Then the dashboard's active character: the one whose kept collection seeds the kills, so its counts go back to it.
  const petChar = char ?? (owner ? undefined : readCharacters(settings).find((c) => c.id === settings[ACTIVE_KEY]));
  const pets = petsFromGame(data?.pets ?? [], PET_IDS);
  const petsAll = readPets(settings[CAPTURED_PETS_KEY]);
  const readFx: PetEffect[] = (data?.petEffects ?? []).map((e) => [e.stat, e.value, false]);
  const effects = readFx.length ? readFx : (petChar && petsAll[petChar.id]?.effects) || [];
  const petsChanged =
    !!petChar && Object.keys(pets).length > 0 && JSON.stringify(petsAll[petChar.id]) !== JSON.stringify({ owned: pets, effects });
  useEffect(() => {
    if (petsChanged) save(CAPTURED_PETS_KEY, JSON.stringify({ ...petsAll, [petChar!.id]: { owned: pets, effects } })).catch(onError);
  }, [petsChanged, petChar?.id, JSON.stringify(pets), JSON.stringify(effects)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Meter started with the game already in: no `00 90` this run, so the kills count from the kept collection.
  const kept = petChar && data && !data.pets.length ? petsAll[petChar.id]?.owned : undefined;
  useEffect(() => {
    if (!kept) return;
    const ids = Object.entries(PET_IDS as Record<string, string>);
    const seed = Object.entries(kept).flatMap(([code, p]) => ids.filter(([, c]) => c === code).map(([id]) => ({ id: Number(id), lvl: p.lvl, exp: p.exp })));
    if (seed.length) invoke("seed_captured_pets", { pets: seed }).catch(onError);
  }, [petChar?.id, !!kept]); // eslint-disable-line react-hooks/exhaustive-deps

  // Item level and combat power, same owner rule: kept on the character, so they stay with the game closed.
  const gs = data?.gearScore ?? undefined;
  const cp = data?.combatPowerNow ?? undefined;
  const powerChanged = !!char && ((gs != null && gs !== char.gs) || (cp != null && cp !== char.cp));
  useEffect(() => {
    if (powerChanged) saveCharacters(save, readCharacters(settings).map((c) => (c.id === char!.id ? { ...c, gs: gs ?? c.gs, cp: cp ?? c.cp } : c))).catch(onError);
  }, [powerChanged, char?.id, gs, cp]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
