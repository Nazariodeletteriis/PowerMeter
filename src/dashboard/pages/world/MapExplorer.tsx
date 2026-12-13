import { useEffect, useMemo, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowsInIcon,
  ArrowsOutIcon,
  CrosshairIcon,
  CubeIcon,
  DiamondIcon,
  FlagIcon,
  HouseIcon,
  LightningIcon,
  MagnifyingGlassIcon,
  PawPrintIcon,
  PolygonIcon,
  SealIcon,
  SwordIcon,
  XIcon,
  type Icon,
} from "@phosphor-icons/react";
import type { Settings } from "../../App";
import { activeId, readCharacters, type Faction } from "../../characters";
import type { T } from "../../i18n";
import { usePoll } from "../../usePoll";
import { ownedPets, petStatus as statusOf } from "../characters/calc";
import { PetGrid } from "../characters/pets";
import { CAPTURED_PETS_KEY, PETS_KEY, readPets } from "../characters/shared";
import { gd, useGd, useIcons } from "./db";
import { MAP_TYPES, MAPS, MAX_ZOOM, MapView, NEAR_SCALE, type MapData, type MapFocus } from "./MapView";
import { clusters, GAME_MAPS, nearCubes, toPixel } from "./cubes";
import CUBE_SPOTS from "../../../data/map/cubes.json";
import { AllNone, MiniChrome, type GatherGroup, type LayerRow } from "./Minimap";
import { CubeCompass } from "./CubeGuide";
import { gatherIcon, instanceAt, loadPoints, MAP_FOCUS_KEY, petSource, petSpots, takeMapFocus, type PetFocus } from "./points";

const FOUND_KEY = "pm.map.found";
/** Layers switched off (layer key → true). */
const HIDDEN_KEY = "pm.map.hidden";
/** Gathering resources switched on (resource keys): they start off, thousands of nodes. */
const GATHER_ON_KEY = "pm.map.gather";
/** Minimap: the map's opacity, the markers' (once "Path Opacity", hence the key) and the hidden cube compass's. */
const MAP_OPACITY_KEY = "pm.map.mapOpacity";
const PATH_OPACITY_KEY = "pm.map.pathOpacity";
const COMPASS_OPACITY_KEY = "pm.map.compassOpacity";
/** Minimap: the map keeps you in the middle as you move, zoomed in (off and on with its button). */
const FOLLOW_KEY = "pm.map.follow";
/** Minimap: out of the way while a game menu is open (Aion 2 in front, the mouse pointer shown), checked this often. */
const HIDE_IN_MENUS_KEY = "pm.map.hideInMenus";
/** Minimap: the zoom it follows you at (MapView `near`), from far out to the closest; NEAR_SCALE as it opens. */
const FOLLOW_ZOOM_KEY = "pm.map.followZoom";
const FOLLOW_ZOOM_MIN = 0.2;
const MENU_POLL_MS = 250;
/** Cube Finder (its widget, opened from the menu): the map's own layers and minimap settings, under pm.cubes.*, opening on these only. */
const CUBE_LAYERS = new Set(["hiddenCube", "teleport", "village"]);
/**
 * Cube Finder's autozoom while it follows you: the zoom widens to keep the cube spots within this many metres of you in
 * view (all of the radius when none is in it), never closer than the Zoom option (so 100 m on a 380 px window is the
 * zoom it had before), in REACH_STEP_M steps so it doesn't breathe with every position. The wheel stops it until
 * Follow is pressed again or a radius is picked.
 */
const RADIUS_KEY = "pm.cubes.radius";
const RADII = [100, 200, 400];
const REACH_STEP_M = 25;
/**
 * Dense markers of these layers merge into one with their count below CLUSTER_UNTIL zoom, when closer than CLUSTER_PX
 * on screen (at the zoom step: up to 1.4× that); the rest always stand alone. A click frames the group: frame() never
 * zooms a focus past MAX_SCALE / 2 (0.75, step 0.71), so groups must be gone by then or a click could not open them.
 */
const CLUSTERED = new Set(["hiddenCube", "monolithMaterial"]);
const CLUSTER_PX = 32;
const CLUSTER_UNTIL = 0.5;
/** A drag or a zoom by hand on the minimap holds the follow this long; the next position after it brings you back. */
const FOLLOW_PAUSE_MS = 10_000;
/** Your dot asks for the position this often: a new one shows at once (each glides there, world.css .wYou). */
const POSITION_POLL_MS = 250;
/** The game's map id last seen and when: a meter restarted inside a rift gets no zone load for the hour. */
const LAST_MAP_KEY = "pm.map.last";
const LAST_MAP_MS = 3_600_000;
function lastMap(): number | undefined {
  try {
    const [id, at] = JSON.parse(localStorage.getItem(LAST_MAP_KEY) ?? "[]");
    return typeof id === "number" && Date.now() - at < LAST_MAP_MS ? id : undefined;
  } catch {
    return undefined;
  }
}
/** A cube the game shows is new to you (yellow) this long, then it has been standing (red). */
const CUBE_NEW_MS = 60_000;
/** Pets picked in the pet panel (creature codes), and "every pet I'm missing" when none is picked. */
const PETS_PICKED_KEY = "pm.map.pets";
const PETS_ALL_KEY = "pm.map.petsAll";
const PET_COLOR = "#E86FB8";
/** The map a character of each faction opens on. */
export const HOME_MAP: Record<Faction, string> = { elyos: "World_L_A", asmodian: "World_D_A" };
const HALF: Record<string, number> = Object.fromEntries(Object.values(GAME_MAPS));
/**
 * `pos` and when it was seen (`at`, ms); `heading`: where your last cast aimed (degrees, atan2 of south and east) at
 * `headingAt`; `cubes`: the hidden cubes standing near you now, game units x y z (they show up within sight only).
 */
export const getPlayerPosition = () =>
  invoke<{ pos: [number, number, number] | null; at: number | null; heading: number | null; headingAt: number | null; map: number | null; cubes: [number, number, number, number, boolean][] }>(
    "get_player_position",
  );

// Subtype → icon, color (world.layer.<subtype> labels the layer).
export const LAYERS: Record<string, [Icon, string]> = {
  teleport: [LightningIcon, "#E8B03A"],
  village: [HouseIcon, "#EAE3D2"],
  seal: [SealIcon, "#6CC46A"],
  battlefield: [SwordIcon, "#FF4D4D"],
  occupation: [FlagIcon, "#E8833A"],
  monolithMaterial: [DiamondIcon, "#4F93EA"],
  hiddenCube: [CubeIcon, "#5FC8D8"],
};
// Subtypes the game lets you complete.
const COMPLETABLE = new Set(["seal", "occupation", "monolithMaterial"]);

type Marker = { type: string; x: number; y: number; z?: number; region: string; label: string; id: string };

/**
 * Hidden cubes: every spot the game can spawn one on (cubes.json: map → [x, y, region, z], map pixels and z in game units).
 * They stand in for the hand-placed hiddenCube markers: 91% of those lie within 20 m of one of these, 41% within 5 m.
 */
const cubeSpots: Record<string, number[][]> = CUBE_SPOTS;

export const markersOf = (m: MapData): Marker[] => [
  ...m.markers.filter(([type]) => MAP_TYPES[type as number] !== "hiddenCube").map(([type, x, y, region, label, id]) => ({
    type: MAP_TYPES[type as number],
    x: x as number,
    y: y as number,
    region: m.regions[region as number]?.name ?? "",
    label: label as string,
    id: id as string,
  })),
  ...(cubeSpots[m.id] ?? []).map(([x, y, region, z], i) => ({ type: "hiddenCube", x, y, z, region: m.regions[region]?.name ?? "", label: "", id: `cube${i}` })),
];

/** localStorage value kept in state; anything unreadable falls back to `init`. */
function useStored<V>(key: string, init: V) {
  const [value, setValue] = useState<V>(() => {
    try {
      return (JSON.parse(localStorage.getItem(key) ?? "null") as V) ?? init;
    } catch {
      return init; // hand-edited
    }
  });
  const set = (next: V | ((v: V) => V)) =>
    setValue((v) => {
      const n = next instanceof Function ? next(v) : next;
      localStorage.setItem(key, JSON.stringify(n));
      return n;
    });
  return [value, set] as const;
}

const label: CSSProperties = { fontSize: 10, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--pm-t3)", margin: "8px 0 4px" };

/**
 * A pet's source as the lines shown, for both the picked list and the grid: "you are here", its rank, then its
 * instances and sides. The first `strong` lines are the emphasized ones (here, rank).
 */
function petNote(t: T, code: string, mapId?: number | null) {
  const s = petSource(t, code, mapId);
  const head = [s.here ? t("world.petSrc.here") : "", s.rank ?? ""].filter(Boolean);
  return { lines: [...head, ...s.lines], here: s.here, strong: head.length };
}

/** A pet's source, one line each: the pet panel's picked list. */
function PetSourceLines({ note }: { note: ReturnType<typeof petNote> }) {
  return (
    <span className="wPetSrc">
      {note.lines.map((line, i) => (
        <span key={line} className={i === 0 && note.here ? "wPetSrcHere" : i < note.strong ? "wPetSrcRank" : undefined}>
          {line}
        </span>
      ))}
    </span>
  );
}

/**
 * You, where the game last placed you: it moves on teleports and on your own casts and effects, not while you walk
 * (the rest is encrypted). Polled in here so the rest of the map doesn't re-render with it.
 */
function You({
  t,
  map,
  onMap,
  onMapId,
  onLost,
  onAt,
}: {
  t: T;
  map: MapData;
  onMap: (id?: string) => void;
  onMapId: (id?: number) => void;
  onLost: (lost: boolean) => void;
  onAt: (px?: [number, number]) => void;
}) {
  const at = usePoll(getPlayerPosition, POSITION_POLL_MS).data;
  // The game's own map id, a dungeon's too (none of the drawn maps): the pet panel puts that instance's pets first.
  const live = at?.map ?? undefined;
  useEffect(() => {
    if (live === undefined) return;
    try {
      localStorage.setItem(LAST_MAP_KEY, JSON.stringify([live, Date.now()]));
    } catch {
      /* storage off: no memory across restarts */
    }
  }, [live]);
  const mapId = live ?? lastMap();
  useEffect(() => onMapId(mapId), [mapId]); // eslint-disable-line react-hooks/exhaustive-deps
  // The game's map unknown while your position is known: not before the first poll (no flash at open), not with the game closed.
  const lost = !!at?.pos && mapId === undefined;
  useEffect(() => onLost(lost), [lost]); // eslint-disable-line react-hooks/exhaustive-deps
  // The map the game says you are on ("" = one we can't draw on); none seen yet: your faction's.
  const where = mapId === undefined ? undefined : (GAME_MAPS[mapId]?.[0] ?? "");
  useEffect(() => onMap(where || undefined), [where]); // eslint-disable-line react-hooks/exhaustive-deps
  const pos = at?.pos;
  const half = HALF[map.id];
  // Map unknown: you on the map you are looking at (your faction's opens first; the Elyos side of a rift is a click away).
  const here = !!half && (where ?? map.id) === map.id;
  const w = map.tiles[0] * map.tile;
  const h = map.tiles[1] * map.tile;
  // Your dot in map pixels, for the minimap to follow.
  const px = here && pos ? toPixel(pos[0], half, w) : undefined;
  const py = here && pos ? toPixel(pos[1], half, h) : undefined;
  useEffect(() => onAt(px === undefined || py === undefined ? undefined : [px, py]), [px, py]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!here) return null;
  const name = t("world.map.you");
  return (
    <>
      {at?.cubes.map(([x, y, , seen, onLoad]) => {
        // New to you for its first minute; standing before you came (zone load) or untaken since: present.
        const present = onLoad || Date.now() - seen > CUBE_NEW_MS;
        const label = t(present ? "world.map.liveCubePresent" : "world.map.liveCubeNew");
        return (
          <div
            key={`${x},${y}`}
            className="wLiveCube"
            data-state={present ? "present" : "new"}
            role="img"
            title={label}
            aria-label={label}
            style={{ left: toPixel(x, half, w), top: toPixel(y, half, h) }}
          />
        );
      })}
      {pos && <div className="wYou" role="img" title={name} aria-label={name} style={{ left: toPixel(pos[0], half, w), top: toPixel(pos[1], half, h) }} />}
    </>
  );
}

/**
 * The world map with its layers (markers, gathering nodes, pet spots), the pet panel and
 * full screen. Used by the Map page and by the Map and Cube Finder widget windows. `takeFocus`: this one answers "Show
 * on map" (showOnMap). `fill`: the map takes its parent's height instead of the page's. `extra`: more buttons in the
 * top-right row. `mini`: the minimap (widget window), with its own controls (Minimap.tsx) and the hidden cube compass
 * until it goes full screen. `cubes`: Cube Finder, the same map with its own settings, opening on CUBE_LAYERS.
 */
export function MapExplorer({
  t,
  settings,
  run,
  takeFocus,
  fill,
  extra,
  mini,
  cubes,
}: {
  t: T;
  settings: Settings;
  run: (action: () => Promise<unknown>) => void;
  takeFocus?: boolean;
  fill?: boolean;
  extra?: ReactNode;
  mini?: boolean;
  cubes?: boolean;
}) {
  const own = (key: string) => (cubes ? key.replace("pm.map.", "pm.cubes.") : key);
  const [mapId, setMapId] = useState(MAPS[0].id);
  const map = MAPS.find((m) => m.id === mapId)!;
  const markers = useMemo(() => markersOf(map), [map]);
  const spots = useMemo(() => markers.filter((m) => m.type === "hiddenCube"), [markers]);
  const [hidden, setHidden] = useStored<Record<string, boolean>>(
    own(HIDDEN_KEY),
    cubes ? Object.fromEntries([...Object.keys(LAYERS), "pet"].filter((id) => !CUBE_LAYERS.has(id)).map((id) => [id, true])) : {},
  );
  const [gatherOn, setGatherOn] = useStored<string[]>(own(GATHER_ON_KEY), []);
  const [mapOpacity, setMapOpacity] = useStored<number>(own(MAP_OPACITY_KEY), 0.85);
  const [pathOpacity, setPathOpacity] = useStored<number>(own(PATH_OPACITY_KEY), 1);
  const [compassOpacity, setCompassOpacity] = useStored<number>(own(COMPASS_OPACITY_KEY), 1);
  const [followMe, setFollowMe] = useStored<boolean>(own(FOLLOW_KEY), true);
  const [hideInMenus, setHideInMenus] = useStored<boolean>(own(HIDE_IN_MENUS_KEY), true);
  const [followZoom, setFollowZoom] = useStored<number>(own(FOLLOW_ZOOM_KEY), NEAR_SCALE);
  const [radius, setRadius] = useStored<number>(RADIUS_KEY, 100);
  const [autoZoom, setAutoZoom] = useState(true);
  const [step, setStep] = useState(0.1); // MapView's first view, before it frames
  const [away, setAway] = useState(false);
  const [me, setMe] = useState<[number, number]>();
  const [pausedUntil, setPausedUntil] = useState(0);
  const [marker, setMarker] = useState<Marker | null>(null);
  const [borders, setBorders] = useState(!cubes);
  const [found, setFound] = useStored<string[]>(FOUND_KEY, []);
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState<MapFocus>();
  const [full, setFull] = useState(false);
  const [panel, setPanel] = useState(false);
  const [picked, setPicked] = useStored<string[]>(PETS_PICKED_KEY, []);
  const [allMissing, setAllMissing] = useStored<boolean>(PETS_ALL_KEY, false);
  const [tip, setTip] = useState<{ x: number; y: number; name: string; lvl: number | null }>();
  // Pet to frame once the points are loaded (from "Show on map", or a row of the pet panel).
  const [frameOn, setFrameOn] = useState<string>();
  const [focusChar, setFocusChar] = useState<string>();
  const points = useGd(loadPoints, "points").data;
  const w = map.tiles[0] * map.tile;
  const h = map.tiles[1] * map.tile;

  // The character whose pets count: the one "Show on map" came from, else the active one.
  const chars = readCharacters(settings);
  const active = activeId(settings, chars);
  const char = chars.some((c) => c.id === focusChar) ? focusChar : active;
  // The map to follow: the one the game says you are on, else the active character's faction world.
  const [gameMap, setGameMap] = useState<string>();
  const [gameMapId, setGameMapId] = useState<number>();
  // The game's map unknown (meter restarted where no zone loads): asks you to pick yours; a pick by hand clears it.
  const [lost, setLost] = useState(false);
  const faction = chars.find((c) => c.id === active)?.faction;
  const home = faction && HOME_MAP[faction];
  const follow = gameMap ?? home;
  const [followed, setFollowed] = useState<string>();
  const owned = char ? ownedPets(readPets(settings[PETS_KEY])[char]?.owned ?? {}, readPets(settings[CAPTURED_PETS_KEY])[char]?.owned) : {};
  const done = (code: string) => statusOf(code, owned) === "max";
  // A picked pet that reaches level 3 leaves the picked list too, not just the map: forgotten ones piled up there.
  const pickedDone = picked.filter(done).join("|");
  useEffect(() => {
    if (pickedDone) setPicked(picked.filter((c) => !done(c)));
  }, [pickedDone]); // eslint-disable-line react-hooks/exhaustive-deps

  const creatures = useGd(() => gd.list("creature"), "creature");
  const nameOf = (code: string) => creatures.data?.find((r) => r.id === code)?.name ?? code;
  const icons = useIcons(panel ? (creatures.data ?? []).map((r) => r.icon) : []);

  const toggleFound = (id: string) => setFound(found.includes(id) ? found.filter((f) => f !== id) : [...found, id]);
  const toggleLayer = (id: string) => setHidden({ ...hidden, [id]: !hidden[id] });


  // "Show on map" from the Builder: this pet only, on its map, with the panel open.
  useEffect(() => {
    if (!takeFocus) return;
    const apply = (f?: PetFocus) => {
      if (!f) return;
      setPicked([f.pet]);
      setFocusChar(f.char);
      setHidden((h) => ({ ...h, pet: false }));
      setPanel(true);
      setFrameOn(f.pet);
    };
    apply(takeMapFocus());
    const onStorage = (e: StorageEvent) => {
      if (e.key === MAP_FOCUS_KEY && e.newValue) apply(takeMapFocus(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [takeFocus]); // eslint-disable-line react-hooks/exhaustive-deps

  // Frame a pet: the map with most of its spots, zoomed on them.
  useEffect(() => {
    if (!points || !frameOn) return;
    setFrameOn(undefined);
    const spots = Object.entries(petSpots(points, frameOn)).sort((a, b) => b[1].length - a[1].length)[0];
    if (!spots) return;
    const [id, list] = spots;
    const xs = list.map((s) => s[1]);
    const ys = list.map((s) => s[2]);
    setMapId(id);
    setMarker(null);
    setFocus({ key: `${frameOn}|${Date.now()}`, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }, [points, frameOn]);

  // Full screen: the window, and the map over everything in it. Esc leaves.
  const setFullscreen = (on: boolean) =>
    run(async () => {
      await getCurrentWindow().setFullscreen(on);
      setFull(on);
    });
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setFullscreen(false);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [full]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void getCurrentWindow().setFullscreen(false).catch(() => {}), []); // leaving the page while full

  // A game menu open (the pointer shows over Aion 2, and this window lies over the game: game_pointer_free): the
  // minimap hides and lets the mouse through to the game. With
  // the pointer always free (Aion 1 controls) it would never show: the option turns it off.
  const watchMenus = mini && !full && hideInMenus;
  useEffect(() => {
    if (!watchMenus) return setAway(false);
    let alive = true;
    const id = setInterval(() => invoke<boolean>("game_pointer_free").then((free) => alive && setAway(free), () => {}), MENU_POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [watchMenus]);
  useEffect(() => {
    if (mini) getCurrentWindow().setIgnoreCursorEvents(away).catch(() => {});
  }, [mini, away]);

  // Named places keep their English game name; the rest use the type
  // (world.marker.<subtype>), plus the number monoliths carry.
  const title = (m: Marker) => {
    const type = t(`world.marker.${m.type}`);
    if (m.type === "monolithMaterial") return m.label ? `${type} ${m.label}` : type;
    return m.label || type;
  };

  const counts: Record<string, number> = {};
  for (const m of markers) counts[m.type] = (counts[m.type] ?? 0) + 1;
  const query = q.trim().toLowerCase();
  const shown = markers.filter(
    (m) => !hidden[m.type] && (!query || `${title(m)} ${m.region} ${t(`world.layer.${m.type}`)}`.toLowerCase().includes(query)),
  );
  // Recounted when the zoom steps or the markers change, not while panning (this doesn't re-render then).
  const foundSet = new Set(found);
  const groups =
    step <= CLUSTER_UNTIL ? clusters(shown, CLUSTER_PX / step, (m) => (CLUSTERED.has(m.type) ? `${m.type}|${foundSet.has(m.id)}` : undefined)) : shown.map((m) => [m]);
  const monoliths = markers.filter((m) => m.type === "monolithMaterial");
  const monolithsFound = monoliths.filter((m) => found.includes(m.id)).length;

  // Gathering nodes of this map, by resource.
  const gather = points?.maps[map.id]?.gather ?? [];
  const gatherCounts: number[] = [];
  for (let i = 0; i < gather.length; i += 3) gatherCounts[gather[i]] = (gatherCounts[gather[i]] ?? 0) + 1;
  const gathered = new Set(gatherOn);

  // Pet spots: the picked pets, else (if asked) every pet; completed ones (level 3) never.
  const petCodes = points ? (picked.length ? picked : allMissing ? Object.keys(points.pets) : []).filter((c) => !done(c)) : [];
  const petKey = petCodes.join("|");
  const dots = useMemo(() => {
    if (!points) return [];
    const info = new Map<number, [string, number | null]>();
    for (const c of petKey.split("|")) for (const [id, name, lvl] of points.pets[c] ?? []) info.set(id, [name, lvl]);
    const list = points.maps[map.id]?.monsters ?? [];
    const out: { x: number; y: number; name: string; lvl: number | null }[] = [];
    for (let i = 0; i < list.length; i += 3) {
      const m = info.get(list[i]);
      if (m) out.push({ x: list[i + 1], y: list[i + 2], name: m[0], lvl: m[1] });
    }
    return out;
  }, [points, petKey, map.id]);

  const hoverDot = (e: PointerEvent<SVGSVGElement>) => {
    const i = (e.target as Element).getAttribute("data-i");
    setTip(i === null ? undefined : dots[Number(i)]);
  };

  // The toggles, shared by the Map page's panel and the minimap's dropdowns.
  const layerRows: LayerRow[] = [
    ...Object.entries(LAYERS)
      .filter(([id]) => counts[id])
      .map(([id, [Ic, c]]) => ({
        id,
        icon: <Ic aria-hidden="true" style={{ color: c, fontSize: 15 }} />,
        name: t(`world.layer.${id}`),
        n: counts[id],
        on: !hidden[id],
        toggle: () => toggleLayer(id),
      })),
    { id: "pet", icon: <PawPrintIcon aria-hidden="true" style={{ color: PET_COLOR, fontSize: 15 }} />, name: t("world.layer.pet"), n: dots.length, on: !hidden.pet, toggle: () => toggleLayer("pet") },
  ];
  const setLayers = (rows: LayerRow[], on: boolean) => setHidden({ ...hidden, ...Object.fromEntries(rows.map((r) => [r.id, !on])) });
  const toggleGather = (key: string) => setGatherOn(gathered.has(key) ? gatherOn.filter((k) => k !== key) : [...gatherOn, key]);
  const setGather = (rows: LayerRow[], on: boolean) => {
    const ids = new Set(rows.map((r) => r.id));
    setGatherOn([...gatherOn.filter((k) => !ids.has(k)), ...(on ? ids : [])]);
  };
  // Resources of this map by group; the names are the game's, never translated.
  const gatherGroups: GatherGroup[] = (points?.groups ?? [])
    .map((group) => ({
      group,
      rows: (points?.resources ?? []).flatMap(([key, name, g], i) =>
        g === group && gatherCounts[i]
          ? [{ id: key, icon: <img src={gatherIcon(key)} alt="" width={18} height={18} />, name, n: gatherCounts[i], on: gathered.has(key), toggle: () => toggleGather(key) }]
          : [],
      ),
    }))
    .filter((g) => g.rows.length);
  const gatherRows = gatherGroups.flatMap((g) => g.rows);
  const layerButton = (r: LayerRow) => (
    <button key={r.id} type="button" className="wBtn wLayer" aria-pressed={r.on} onClick={r.toggle}>
      {r.icon}
      <span style={{ flex: 1 }}>{r.name}</span>
      <span className="mono" style={{ fontSize: 11, color: "var(--pm-t3)" }}>
        {r.n}
      </span>
    </button>
  );

  // Status of a picked pet in the panel.
  const petStatus = (code: string): { text: string; frame?: boolean; monsters?: string } => {
    if (done(code)) return { text: t("world.map.petDone") };
    const monsters = [...new Set((points?.pets[code] ?? []).map((m) => m[1]))].join(", ") || undefined;
    const spots = points ? petSpots(points, code) : {};
    if (!Object.keys(spots).length) return { text: t("world.map.petNoCoords") };
    if (spots[map.id]) return { text: t("world.map.petHere", { n: spots[map.id].length }), frame: true, monsters };
    const other = Object.keys(spots).sort((a, b) => spots[b].length - spots[a].length)[0];
    return { text: t("world.map.petElsewhere", { map: MAPS.find((m) => m.id === other)?.name ?? other }), frame: true, monsters };
  };
  // Where each pet comes from; in an instance, its pets first and marked.
  const instance = instanceAt(gameMapId);
  const noteOf = (code: string) => petNote(t, code, gameMapId);
  const here = (id: string) => petSource(t, id, gameMapId).here;
  const gridRows = creatures.data && (allMissing ? creatures.data.filter((r) => !done(r.id)) : creatures.data);
  const petRows = gridRows && instance ? gridRows.filter((r) => here(r.id)).concat(gridRows.filter((r) => !here(r.id))) : gridRows;
  const togglePick = (code: string) => setPicked(picked.includes(code) ? picked.filter((c) => c !== code) : [...picked, code]);

  const fullLabel = t(full ? "world.map.exitFullscreen" : "world.map.fullscreen");
  const compact = mini && !full;
  const following = !!compact && followMe && Date.now() >= pausedUntil;
  // Cube Finder's autozoom: map pixels from you to the farthest spot within the radius.
  const half = HALF[map.id];
  let reach: number | undefined;
  if (cubes && autoZoom && following && me && half) {
    const pos = [(me[0] / w) * 2 * half - half, (me[1] / h) * 2 * half - half];
    const far = nearCubes(spots, pos, half, w, h, new Set(), radius, Infinity).filter((g) => g.metres <= radius).pop()?.metres ?? radius;
    reach = (Math.max(1, Math.ceil(far / REACH_STEP_M)) * REACH_STEP_M * 100 * w) / (2 * half);
  }
  const zoomFrom = (p: { x: number; y: number }[]) => {
    if (compact) setPausedUntil(Date.now() + FOLLOW_PAUSE_MS);
    setMarker(null);
    const xs = p.map((m) => m.x);
    const ys = p.map((m) => m.y);
    setFocus({ key: `group|${Date.now()}`, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  };
  const pickZone = (id: string) => {
    setMapId(id);
    setMarker(null);
    setFocus(undefined);
  };
  // Opens on the followed map and moves when it changes; a zone picked by hand or a "Show on map" holds until then.
  // Set while rendering, so the map shown first is already the right one.
  if (follow !== followed) {
    setFollowed(follow);
    if (follow) pickZone(follow);
  }
  const chooseZone = (id: string) => {
    pickZone(id);
    setLost(false);
  };

  return (
    <div
      className={["wExplorer", fill && "wFill", compact && "mm"].filter(Boolean).join(" ")}
      data-full={full || undefined}
      data-away={away || undefined}
      data-following={following || undefined}
      style={compact ? ({ "--mm-map": mapOpacity, "--mm-path": pathOpacity, "--mm-compass": compassOpacity } as CSSProperties) : undefined}
    >
      <MapView
        t={t}
        map={map}
        focus={focus}
        center={following ? me : undefined}
        onPan={
          compact
            ? (zoom) => {
                setPausedUntil(Date.now() + FOLLOW_PAUSE_MS);
                if (zoom) setAutoZoom(false);
              }
            : undefined
        }
        zoomButtons={!compact}
        near={compact ? followZoom : undefined}
        reach={reach}
        onStep={setStep}
        onBareClick={() => setMarker(null)}
        world={
          <>
            {borders && map.regions.length > 0 && (
              <>
                <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
                  {map.regions.map((r) => r.poly.map((p, i) => <polygon key={r.name + i} points={p.join(" ")} vectorEffect="non-scaling-stroke" />))}
                </svg>
                {map.regions.map((r) => (
                  <div key={r.name} className="wRegion" style={{ left: r.at[0], top: r.at[1] }} aria-hidden="true">
                    {r.name}
                  </div>
                ))}
              </>
            )}
            {points &&
              gather.map((_, i) => {
                if (i % 3) return null;
                const key = points.resources[gather[i]][0];
                return gathered.has(key) ? <img key={i} className="wGather" src={gatherIcon(key)} alt="" style={{ left: gather[i + 1], top: gather[i + 2] }} /> : null;
              })}
            {groups.map((g) => {
              const m = g[0];
              const [Ic, c] = LAYERS[m.type];
              if (g.length > 1) {
                const name = t("world.map.cluster", { n: g.length, layer: t(`world.layer.${m.type}`) });
                return (
                  <button
                    key={`group${m.id}`}
                    type="button"
                    className="wMarker wCluster"
                    data-found={foundSet.has(m.id) || undefined}
                    title={name}
                    aria-label={name}
                    style={{ left: g.reduce((a, p) => a + p.x, 0) / g.length, top: g.reduce((a, p) => a + p.y, 0) / g.length, "--c": c } as CSSProperties}
                    onClick={() => zoomFrom(g)}
                  >
                    {g.length}
                  </button>
                );
              }
              const name = title(m);
              return (
                <button
                  key={m.id}
                  type="button"
                  className="wMarker"
                  data-found={found.includes(m.id) || undefined}
                  title={name}
                  aria-label={name}
                  style={{ left: m.x, top: m.y, "--c": c } as CSSProperties}
                  onClick={() => setMarker(m)}
                >
                  <Ic aria-hidden="true" />
                </button>
              );
            })}
            {!hidden.pet && dots.length > 0 && (
              // Over the markers: picked pets are what you look for. Spots are read through the pet panel's list; the dots themselves are for the mouse.
              <svg className="wPetDots" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true" onPointerOver={hoverDot} onPointerOut={() => setTip(undefined)}>
                {dots.map((d, i) => (
                  <circle key={i} data-i={i} cx={d.x} cy={d.y} vectorEffect="non-scaling-stroke" />
                ))}
              </svg>
            )}
            <You t={t} map={map} onMap={setGameMap} onMapId={setGameMapId} onLost={setLost} onAt={setMe} />
            {tip && (
              <div className="wTip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
                {tip.name}
                {tip.lvl != null && <span>{t("world.db.lv", { n: tip.lvl })}</span>}
              </div>
            )}
            {marker && (
              <div key={marker.id} className="wPopup" style={{ left: marker.x, top: marker.y }} role="dialog" aria-label={title(marker)}>
                <div style={{ display: "flex" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500 }}>{title(marker)}</div>
                    <div style={{ fontSize: 11, color: "var(--pm-t3)" }}>
                      {[marker.label && marker.type !== "monolithMaterial" && t(`world.marker.${marker.type}`), marker.region].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <button type="button" className="close" aria-label={t("world.map.close")} onClick={() => setMarker(null)}>
                    <XIcon aria-hidden="true" />
                  </button>
                </div>
                {COMPLETABLE.has(marker.type) && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className={found.includes(marker.id) ? "wMapBtn" : "wMapBtn fill"} onClick={() => toggleFound(marker.id)}>
                      {t(found.includes(marker.id) ? "world.map.markNotFound" : "world.map.markFound")}
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        }
      >
        {compact ? (
          <CubeCompass t={t} settings={settings}>
            {(next) => (
              <MiniChrome
                t={t}
                run={run}
                label={cubes ? "cubes" : "map"}
                zone={mapId}
                zones={MAPS}
                onZone={chooseZone}
                lost={lost}
                layers={[
                  ...layerRows,
                  ...(map.regions.length > 0
                    ? [{ id: "borders", icon: <PolygonIcon aria-hidden="true" style={{ fontSize: 15 }} />, name: t("world.map.regions"), on: borders, toggle: () => setBorders(!borders) }]
                    : []),
                ]}
                setLayers={(on) => {
                  setLayers(layerRows, on);
                  setBorders(on);
                }}
                gather={gatherGroups}
                setGather={setGather}
                opacities={[
                  { label: t("world.map.mapOpacity"), value: mapOpacity, min: 0, set: setMapOpacity },
                  { label: t("world.map.iconOpacity"), hint: t("world.map.pathOpacityHint"), value: pathOpacity, min: 0.1, set: setPathOpacity },
                  { label: t("world.map.compassOpacity"), value: compassOpacity, min: 0, set: setCompassOpacity },
                  {
                    label: t("world.map.zoom"),
                    hint: t("world.map.zoomHint"),
                    value: followZoom,
                    min: FOLLOW_ZOOM_MIN,
                    max: MAX_ZOOM,
                    base: NEAR_SCALE,
                    set: (v) => {
                      setFollowZoom(v);
                      setPausedUntil(0); // back on you, at this zoom
                    },
                  },
                ]}
                options={
                  cubes && (
                    <label className="mmSlider" title={t("world.map.radiusHint")}>
                      <span>{t("world.map.radius")}</span>
                      <select
                        value={radius}
                        onChange={(e) => {
                          setRadius(Number(e.target.value));
                          setAutoZoom(true);
                          setPausedUntil(0);
                        }}
                      >
                        {RADII.map((r) => (
                          <option key={r} value={r}>
                            {new Intl.NumberFormat(document.documentElement.lang || "en", { style: "unit", unit: "meter" }).format(r)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                }
                pets={panel}
                setPets={setPanel}
                onFullscreen={() => setFullscreen(true)}
                // Cube Finder: following at a zoom set by hand shows off, so one press brings the autozoom back.
                follow={following && (!cubes || autoZoom)}
                setFollow={(on) => {
                  setPausedUntil(0);
                  setFollowMe(on);
                  if (on) setAutoZoom(true);
                }}
                rail={next}
                hideInMenus={hideInMenus}
                setHideInMenus={setHideInMenus}
              />
            )}
          </CubeCompass>
        ) : (
          <>
            <div className="wPanel">
              <select value={mapId} onChange={(e) => chooseZone(e.target.value)} aria-label={t("world.map.zone")} aria-describedby="wMapNote">
                {MAPS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <p id="wMapNote" className="wMapNote" role="status">
                {lost ? t("world.map.unknown") : ""}
              </p>
              <div className="wPanelHead" style={{ ...label, marginTop: 4 }}>
                <span>{t("world.map.layers")}</span>
                <AllNone t={t} rows={layerRows} set={(on) => setLayers(layerRows, on)} />
              </div>
              {layerRows.map(layerButton)}
              {gatherRows.length > 0 && (
                <>
                  <div className="wPanelHead" style={label}>
                    <span>{t("world.map.gathering")}</span>
                    <AllNone t={t} rows={gatherRows} set={(on) => setGather(gatherRows, on)} />
                  </div>
                  {gatherGroups.map((g) => (
                    <div key={g.group} role="group" aria-label={t(`world.layer.${g.group}`)} style={{ display: "contents" }}>
                      <div className="wPanelSub">{t(`world.layer.${g.group}`)}</div>
                      {g.rows.map(layerButton)}
                    </div>
                  ))}
                </>
              )}
              {monoliths.length > 0 && (
                <div style={{ borderTop: "1px solid var(--pm-line)", marginTop: 8, paddingTop: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                    <span>{t("world.map.monolithsFound")}</span>
                    <span className="mono">
                      {monolithsFound}/{monoliths.length}
                    </span>
                  </div>
                  <div style={{ height: 4, background: "var(--pm-s3)", borderRadius: 2 }} aria-hidden="true">
                    <div style={{ height: "100%", width: `${(monolithsFound / monoliths.length) * 100}%`, background: "#4F93EA", borderRadius: 2 }} />
                  </div>
                </div>
              )}
            </div>

            <div className="wMapTools">
              <label className="wMapSearch">
                <MagnifyingGlassIcon aria-hidden="true" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("world.map.search")} aria-label={t("world.map.search")} />
              </label>
              {map.regions.length > 0 && (
                <button type="button" className="wRouteBtn" aria-pressed={borders} onClick={() => setBorders(!borders)}>
                  <PolygonIcon aria-hidden="true" />
                  {t("world.map.regions")}
                </button>
              )}
              <button type="button" className="wRouteBtn" aria-pressed={panel} onClick={() => setPanel(!panel)}>
                <PawPrintIcon aria-hidden="true" />
                {t("world.map.pets")}
              </button>
              {extra}
              <button type="button" className="wRouteBtn wIconBtn" aria-pressed={full} title={fullLabel} aria-label={fullLabel} onClick={() => setFullscreen(!full)}>
                {full ? <ArrowsInIcon aria-hidden="true" /> : <ArrowsOutIcon aria-hidden="true" />}
              </button>
            </div>
          </>
        )}

        {panel && (
          <section className="wPetPanel" aria-label={t("world.map.pets")}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 style={{ flex: 1, fontSize: 14, fontWeight: 500, margin: 0 }}>{t("world.map.pets")}</h2>
              {picked.length > 0 && (
                <button type="button" className="wMapBtn" onClick={() => setPicked([])}>
                  {t("world.map.petsClear")}
                </button>
              )}
              <button type="button" className="close wPanelClose" aria-label={t("world.map.close")} onClick={() => setPanel(false)}>
                <XIcon aria-hidden="true" />
              </button>
            </div>
            <div style={{ fontSize: 12, color: "var(--pm-t2)" }}>{t(char ? "world.map.petsHint" : "world.map.petsNoChar")}</div>
            {instance && <div className="wPetHere">{t("world.petSrc.inInstance", { name: instance })}</div>}
            {/* Also a filter: the grid below drops the pets at MAX. */}
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
              <input type="checkbox" checked={allMissing} onChange={(e) => setAllMissing(e.target.checked)} />
              {t("world.map.petsAllMissing")}
            </label>
            {picked.length > 0 && (
              <ul className="wPetPicked">
                {picked.map((code) => {
                  const s = petStatus(code);
                  return (
                    <li key={code}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameOf(code)}</span>
                        <span style={{ fontSize: 11, color: "var(--pm-t3)" }}>{s.text}</span>
                        <PetSourceLines note={noteOf(code)} />
                        {s.monsters && (
                          <span className="wPetMonsters" title={s.monsters}>
                            {t("world.map.petMonsters", { list: s.monsters })}
                          </span>
                        )}
                      </span>
                      {s.frame && (
                        <button type="button" className="close" title={t("world.map.petFrame")} aria-label={`${t("world.map.petFrame")}: ${nameOf(code)}`} onClick={() => setFrameOn(code)}>
                          <CrosshairIcon aria-hidden="true" />
                        </button>
                      )}
                      <button type="button" className="close" title={t("world.map.petRemove")} aria-label={`${t("world.map.petRemove")}: ${nameOf(code)}`} onClick={() => togglePick(code)}>
                        <XIcon aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {petRows ? (
              <PetGrid
                t={t}
                rows={petRows}
                icons={icons}
                owned={owned}
                isOn={(id) => picked.includes(id)}
                onPick={togglePick}
                note={noteOf}
              />
            ) : (
              <div style={{ fontSize: 12, color: "var(--pm-t3)" }}>{creatures.error ?? t("world.db.loading")}</div>
            )}
          </section>
        )}

        {!compact && query && shown.length === 0 && <div className="wMapLabel">{t("world.map.noResults", { q: q.trim() })}</div>}
      </MapView>
    </div>
  );
}
