/**
 * The Stadtansicht as the agent bridge sees it (ADR 0064): its name, the
 * actions it offers, how they read their words, and which places stand
 * in the picture. The page's `city-view.tsx` and the server's check of a
 * `bediene` step (`ask-surface.ts`) share it, so both read a step alike.
 * Free of the DOM and of three.js: plain numbers in, plain numbers out.
 */
import * as PMath from "./portable-math";
import { RENDER_STYLES } from "./render-style";
import type { RenderStyle } from "./render-style";
import { timeProblem } from "./scene-clock";
import type { TimeChange } from "./scene-clock";
import { foldName } from "./stadtwissen";

/** The Stadtansicht's accessible name: how a step names it. */
export const CITY_VIEW_LABEL = "Stadtansicht";
/** The name of the stand-ins' list: what is in the picture. */
export const IN_VIEW_LABEL = "Im Bild";

/** What the Stadtansicht lets an agent do, in the bridge's words. */
export const CITY_VIEW_ACTIONS = [
  "setTime",
  "setStyle",
  "setLayer",
  "setLayers",
  "setMode",
  "select",
  "show",
] as const;
export type CityViewAction = (typeof CITY_VIEW_ACTIONS)[number];

/** The Stadtansicht's ways of seeing: on foot, flying, the drawing. */
export const CITY_VIEW_MODES = ["walk", "fly", "model"] as const;
export type CityViewMode = (typeof CITY_VIEW_MODES)[number];

const MODE_WORDS: Record<string, CityViewMode> = {
  walk: "walk",
  gehen: "walk",
  zu_fuss: "walk",
  fly: "fly",
  fliegen: "fly",
  model: "model",
  modell: "model",
  plan: "model",
};

/** A mode named by its id or its German word; null for none. */
export function modeOf(text: unknown): CityViewMode | null {
  if (typeof text !== "string") {
    return null;
  }
  return MODE_WORDS[foldName(text).replaceAll(" ", "_")] ?? null;
}

/** A picture style named by its id or its label, case and accents aside;
 *  null for none. */
export function styleOf(text: unknown): RenderStyle | null {
  if (typeof text !== "string") {
    return null;
  }
  const want = foldName(text);
  return (
    RENDER_STYLES.find(
      (s) => foldName(s.id) === want || foldName(s.label) === want
    )?.id ?? null
  );
}

const pad = (h: string | undefined) => (h ?? "").padStart(2, "0");

const CLOCK = /^(?<h>\d{1,2}):(?<m>\d{2})(?:\s*uhr)?$/iu;
const DAY = /^(?<d>\d{4}-\d{2}-\d{2})$/u;
const BOTH = /^(?<d>\d{4}-\d{2}-\d{2})[ T](?<h>\d{1,2}):(?<m>\d{2})$/u;

/**
 * `setTime`'s words as a change of the scene's time: "20:15", "20:15 Uhr",
 * "2026-06-21" or "2026-06-21 20:15", in the city's clock. A string that
 * names the problem otherwise (`timeProblem`'s words, or the forms it
 * takes).
 */
export function parseCityTime(text: unknown): TimeChange | string {
  const forms =
    "Gib die Zeit als „20:15“, „2026-06-21“ oder „2026-06-21 20:15“ an.";
  if (typeof text !== "string") {
    return forms;
  }
  const t = text.trim();
  let change: TimeChange | null = null;
  const both = BOTH.exec(t)?.groups;
  const clock = CLOCK.exec(t)?.groups;
  const day = DAY.exec(t)?.groups;
  if (both) {
    change = { datum: both.d, uhrzeit: `${pad(both.h)}:${both.m}` };
  } else if (clock) {
    change = { uhrzeit: `${pad(clock.h)}:${clock.m}` };
  } else if (day) {
    change = { datum: day.d };
  }
  if (!change) {
    return forms;
  }
  return timeProblem(change) ?? change;
}

/** A place the Stadtansicht can stand in for: where it is and how tall. */
export interface ViewPlace {
  name: string;
  x: number;
  y: number;
  /** ground at its foot (m a.s.l.); the eye's height less 2 m where unknown */
  z?: number;
  /** height above ground (m) */
  h?: number;
  /** its footprint radius (m) */
  r?: number;
}

/** The camera as the projection reads it (snapshot.ts's CameraStateJson). */
export interface ViewCamera {
  epsg: { x: number; y: number };
  /** vertical field of view (degrees) */
  fov: number;
  headingDeg: number;
  pitchDeg: number;
  pos: { y: number };
}

/** A place on the screen: x and y from the top left, 0 to 1; how far
 *  ahead (m). */
export interface ScreenSpot {
  depth: number;
  x: number;
  y: number;
}

const DEG = Math.PI / 180;

/**
 * Where `place`'s middle stands on a screen of `aspect` (width over
 * height) seen through `camera`, a perspective one; null behind the eye or
 * off the screen. Its middle: half its height over its ground.
 */
export function projectPlace(
  camera: ViewCamera,
  aspect: number,
  place: ViewPlace
): ScreenSpot | null {
  const ground = place.z ?? camera.pos.y - 2;
  const up = ground + (place.h ?? 0) / 2 - camera.pos.y;
  const east = place.x - camera.epsg.x;
  const north = place.y - camera.epsg.y;
  const h = camera.headingDeg * DEG;
  const p = camera.pitchDeg * DEG;
  const [sh, ch, sp, cp] = [
    PMath.sin(h),
    PMath.cos(h),
    PMath.sin(p),
    PMath.cos(p),
  ];
  // the camera's axes in east, north, up
  const ahead = east * sh * cp + north * ch * cp + up * sp;
  if (ahead <= 1) {
    return null;
  }
  const right = east * ch - north * sh;
  const lift = -east * sh * sp - north * ch * sp + up * cp;
  const half = PMath.tan((camera.fov * DEG) / 2);
  const nx = right / (ahead * half * aspect);
  const ny = lift / (ahead * half);
  if (Math.abs(nx) > 1 || Math.abs(ny) > 1) {
    return null;
  }
  return { x: (nx + 1) / 2, y: (1 - ny) / 2, depth: ahead };
}

/** How far a place may stand to be a stand-in (m). */
export const IN_VIEW_REACH = 2500;
/** The most stand-ins at once: keys and screen readers can still walk
 *  through them. */
export const IN_VIEW_MAX = 24;

/**
 * The places in the picture, each with its spot: within reach, on the
 * screen, nearest first, `max` at most. Names stand once: the nearest of
 * namesakes.
 */
export function placesInView<P extends ViewPlace>(
  camera: ViewCamera,
  aspect: number,
  places: readonly P[],
  max: number = IN_VIEW_MAX
): (P & { spot: ScreenSpot })[] {
  const seen = new Set<string>();
  return places
    .flatMap((place) => {
      const spot = projectPlace(camera, aspect, place);
      return spot && spot.depth <= IN_VIEW_REACH ? [{ ...place, spot }] : [];
    })
    .sort((a, b) => a.spot.depth - b.spot.depth)
    .filter((p) => {
      const key = foldName(p.name);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, max);
}
