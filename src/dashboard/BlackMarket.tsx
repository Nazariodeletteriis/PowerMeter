import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { PawPrintIcon } from "@phosphor-icons/react";
import { usePetWindow } from "./PetPopup";
import { startMove } from "./pages/world/Minimap";
import { GameIcon } from "./pages/world/db";
import { marketPets, ownedPets, petExpMax, petsFromGame, type PetSet } from "./pages/characters/calc";
import { CAPTURED_PETS_KEY, PETS_KEY, readPets } from "./pages/characters/shared";
import { activeId, readCharacters } from "./characters";
import type { Settings } from "./App";
import { loadPoints, petSource, petSpots, type MapPoints } from "./pages/world/points";
import PET_IDS from "../data/pet_ids.json";
import PET_ITEMS from "../data/pet_items.json";
import PET_GENUS from "../data/pet_genus_effects.json";

/**
 * Spots on the map (all maps summed) under which a pet counts as hard to farm. 0 = only bosses, dungeons or events
 * (58 pets of 207); among the others, under 15 spots is roughly the rarest 10%.
 */
const HARD_SPOTS = 15;
// The game sends nothing when the shop closes (packets_20261119_212907 / _215945: ESC, Exit and X, on the combat
// connection and on the game's other one). The shop is a game menu: the mouse pointer shows while it is open, and Aion 2
// locks it to the camera again once it is closed. The panel goes 5 s after that (Nazario), polled every half second;
// at most 5 min after the last tab opened or pet bought, for a pointer that never locks.
const POINTER_LOCKED_MS = 5_000;
const POLL_MS = 500;
const MAX_SHOW_MS = 300_000;
/** The pips' colour by genus (pet_genus_effects.json), the Soul Crystals of the Builder's Pet window (assets/pm/genus). */
const GENUS_COLOR: Record<string, string> = { Intellect: "#3d8bff", Feral: "#e5384a", Nature: "#3fd65a", Trans: "#f2c230", Special: "#3fd6d0" };
const GENUS = (PET_GENUS as { genus: Record<string, string> }).genus;
const ALL_MAX_MS = 4000; // the "all at MAX" line goes sooner, like the kill card
const LEAVE_MS = 150; // .bmPanel.isLeaving / .bmRow.isLeaving transition
const MAX_ROWS = 10; // rows of 42px or more (the lines of where the pet comes from); the window takes the panel's height (ResizeObserver below)

const ITEM_PET = PET_ITEMS as Record<string, string>;
const spotCount = (points: MapPoints, code: string) => Object.values(petSpots(points, code)).reduce((n, s) => n + s.length, 0);
/**
 * The collection: the game's (read since the login, or seeded by the dashboard from the saved one), else the active
 * character's saved one with the pets marked by hand (as the map has it); null when there is none: unknown, not "none owned".
 */
const loadPets = () =>
  Promise.all([
    invoke<{ pets?: { id: number; lvl: number; exp: number }[]; petsRead?: boolean }>("get_captured_character"),
    invoke<Settings>("get_settings"),
  ]).then(([c, settings]): PetSet | null => {
    if (c.petsRead || c.pets?.length) return petsFromGame(c.pets ?? [], PET_IDS as Record<string, string>);
    const char = activeId(settings, readCharacters(settings));
    const saved = char ? readPets(settings[CAPTURED_PETS_KEY])[char]?.owned : undefined;
    const manual = char ? readPets(settings[PETS_KEY])[char]?.owned : undefined;
    return saved || manual ? ownedPets(manual ?? {}, saved) : null;
  });

/**
 * The Black Market panel, window "petmarket" (powermeter.rs pet_overlay). lib.rs's tick sends "black-market" with the pets on sale (item ids)
 * when a shop tab opens, and again without the one just bought. Which pets and in what order: the petMarket.* settings
 * (by default those not at MAX yet, hard to farm first).
 */
export function BlackMarket() {
  const { t, lang, settings, list, icons } = usePetWindow();
  const creatures = list.data;
  const [items, setItems] = useState<number[]>();
  const [bought, setBought] = useState<number>(); // the item just bought: its row leaves instead of vanishing
  const [leaving, setLeaving] = useState(false);
  const [owned, setOwned] = useState<PetSet | null>(); // undefined while loading, null = unknown
  const [points, setPoints] = useState<MapPoints>();
  const shown = useRef<number[]>(undefined);
  // The pets the panel lists: a purchase of one the filters hide has no row to leave.
  const listed = useRef(new Set<string>());

  useEffect(() => {
    const refresh = () => loadPets().then(setOwned, () => setOwned((o) => (o === undefined ? null : o)));
    const stopMarket = listen<number[]>("black-market", ({ payload }) => {
      const prev = shown.current;
      // The same list less one item is a purchase.
      const sold = prev && payload.length === prev.length - 1 && payload.every((id) => prev.includes(id));
      shown.current = payload;
      const gone = sold ? prev.find((id) => !payload.includes(id)) : undefined;
      setBought(gone !== undefined && listed.current.has(ITEM_PET[String(gone)]) ? gone : undefined);
      setItems(payload);
      setLeaving(false);
      refresh();
      loadPoints().then(setPoints, () => {});
    });
    // A purchase adds exp to the pet bought, a kill to some pet, and the game's own collection replaces a kept one
    // (the meter started with the game already in): the counts stay current while the panel is up.
    const stopKills = listen("pet-kill", () => shown.current && refresh());
    const stopCollection = listen("pet-collection", () => shown.current && refresh());
    return () => {
      for (const stop of [stopMarket, stopKills, stopCollection])
        stop.then(
          (f) => f(),
          () => {},
        );
    };
  }, []);

  useEffect(() => {
    if (bought === undefined) return;
    const id = window.setTimeout(() => setBought(undefined), LEAVE_MS);
    return () => clearTimeout(id);
  }, [bought]);

  // The bought item stays in its place for its exit; the rest as the settings say (impostazioni.tsx WIDGET_DEFAULTS).
  const onlyMissing = settings["petMarket.onlyMissing"] === "true";
  const showMax = settings["petMarket.showMax"] === "true";
  const sort = settings["petMarket.sort"] || "hard";
  const pets = useMemo(() => {
    if (!items || owned === undefined || !points) return undefined;
    const sale = (bought === undefined ? items : [...items, bought]).flatMap((id) => {
      const code = ITEM_PET[String(id)];
      return code ? [{ code, gone: id === bought }] : [];
    });
    const name = (code: string) => creatures?.find((r) => r.id === code)?.name ?? code;
    return marketPets(sale, owned ?? undefined, (code) => spotCount(points, code) < HARD_SPOTS, { showMax, onlyMissing, sort, name, lang });
  }, [items, bought, owned, points, creatures, showMax, onlyMissing, sort, lang]);
  const empty = !!pets && !pets.some((p) => !p.gone);
  useEffect(() => {
    listed.current = new Set(pets?.filter((p) => !p.gone).map((p) => p.code));
  }, [pets]);

  // The panel stays while the shop is open (the pointer shows), goes once the pointer is locked again; every new list
  // rearms the time.
  useEffect(() => {
    if (!items) return;
    if (empty) {
      const id = window.setTimeout(() => setLeaving(true), ALL_MAX_MS);
      return () => clearTimeout(id);
    }
    let alive = true;
    let lockedAt: number | undefined;
    const cap = window.setTimeout(() => setLeaving(true), MAX_SHOW_MS);
    const poll = window.setInterval(
      () =>
        invoke<boolean>("game_pointer_locked").then((locked) => {
          if (!alive) return;
          if (!locked) lockedAt = undefined;
          else if (Date.now() - (lockedAt ??= Date.now()) >= POINTER_LOCKED_MS) setLeaving(true);
        }, () => {}),
      POLL_MS,
    );
    return () => {
      alive = false;
      clearTimeout(cap);
      clearInterval(poll);
    };
  }, [items, empty]);
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => {
      shown.current = undefined;
      setItems(undefined);
    }, LEAVE_MS);
    return () => clearTimeout(id);
  }, [leaving]);

  // The window lets the mouse through to the game, but while the panel shows it takes it, to be moved by its title;
  // and it is as tall as the panel (plus its offset and shadow), so no clear area below it holds the game's clicks.
  const visible = !!pets && (!!items?.length || bought !== undefined);
  useEffect(() => {
    getCurrentWindow().setIgnoreCursorEvents(!visible).catch(() => {});
  }, [visible]);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = panel.current;
    if (!visible || !el) return;
    const fit = new ResizeObserver(() => {
      getCurrentWindow().setSize(new LogicalSize(360, Math.ceil(el.offsetHeight) + 8 + 24)).catch(() => {});
    });
    fit.observe(el);
    return () => fit.disconnect();
  }, [visible]);

  return (
    <div aria-live="polite">
      {/* Nothing left on sale (the last pet bought): no "all at MAX" line, the panel goes. */}
      {visible && (
        <section ref={panel} className={`bmPanel${leaving ? " isLeaving" : ""}`} aria-labelledby="bmTitle">
          <h2 id="bmTitle" className="bmTitle" onPointerDown={(e) => startMove(e, (action) => void action().catch(() => {}))}>
            {t("widgetset.blackMarket")}
          </h2>
          {/* Closed by hand: gone until the next shop tab opens (the next "black-market" clears isLeaving). */}
          <button type="button" className="bmClose" aria-label={t("window.close")} title={t("window.close")} onClick={() => setLeaving(true)}>
            ×
          </button>
          {empty && bought === undefined ? (
            <p className="bmEmpty">{t(onlyMissing ? "widgetset.petMarketAllOwned" : "widgetset.petMarketAllMax")}</p>
          ) : (
            <ul className="bmList">
              {pets.slice(0, MAX_ROWS).map((p, i) => {
                const row = creatures?.find((r) => r.id === p.code);
                const src = petSource(t, p.code);
                const where = [src.rank, ...src.lines].filter(Boolean).join(" · ");
                return (
                  <li key={p.code} className={`bmRow${p.gone ? " isLeaving" : ""}`} style={{ "--i": i } as CSSProperties}>
                    <GameIcon url={row?.icon ? icons[row.icon] : undefined} grade={row?.grade} size={32} glyph={<PawPrintIcon />} />
                    <span className="bmText">
                      <span className="bmName">{row?.name ?? t("characters.builder.tab.pet")}</span>
                      {p.hard && <span className="bmHard">{t("widgetset.petHard")}</span>}
                      <span className="bmWhere">{where}</span>
                    </span>
                    <span className="bmLevel">
                      {p.lvl ? (
                        <span className="bmCount">{p.status === "max" ? "MAX" : `${Math.min(petExpMax(p.lvl), p.exp)}/${petExpMax(p.lvl)}`}</span>
                      ) : p.status === "unknown" ? (
                        <span className="bmLocked" role="img" aria-label={t("widgetset.petUnknown")} title={t("widgetset.petUnknown")}>
                          ?
                        </span>
                      ) : (
                        <span className="bmLocked">{t("widgetset.petLocked")}</span>
                      )}
                      <span
                        className="bmPips"
                        style={GENUS_COLOR[GENUS[p.code]] ? ({ "--genus": GENUS_COLOR[GENUS[p.code]] } as CSSProperties) : undefined}
                        {...(p.lvl
                          ? {
                              role: "img",
                              "aria-label": t("characters.builder.pets.level", {
                                n: p.lvl,
                              }),
                            }
                          : { "aria-hidden": true })}
                      >
                        {[1, 2, 3].map((n) => (
                          <span key={n} className={n <= p.lvl ? "isOn" : undefined} />
                        ))}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
