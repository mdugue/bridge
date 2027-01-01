/**
 * What the scene measures of a loaded design and its neighbours (ADR
 * 0054): plain figures, metres and hours, that cross from the scene's
 * worker to the page (app/_components/design-study.ts makes them,
 * design-answer.ts words them for the model). No triangle is among them.
 */
import type { BuildingSun } from "./design-shade";

/** Below this the sun counts for none (degrees): the norm's least sun
 *  height for Germany. */
export const LEAST_SUN_DEG = 11;
/** A sun position every so many minutes: what the hours are exact to. */
export const STEP_MINUTES = 10;

/** A shadow on level ground at one instant. */
export interface Shadow {
  /** the sun's height (degrees) */
  sun: number;
  /** how far the shadow of a point `height` m up falls (m) */
  length: number;
  /** the bearing it falls toward (degrees from north) */
  toward: number;
}

/** A building beside the design, as a card and a flight need it. */
export interface DesignNeighbour {
  /** "" where the model has none */
  name: string;
  addr: string;
  id: string;
  /** m, null where unknown */
  height: number | null;
  /** its middle (EPSG), its ground (m NHN), its reach (m) */
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface DesignFigures {
  /** what the file calls itself; never the file's own name */
  title: string | null;
  parts: number;
  /** its lowest to its highest point (m) */
  height: number;
  /** its highest point over the lowest ground under it (m), and NHN */
  overGround: number | null;
  top: number;
  /** whether it has a body to measure from above; without one (a landscape
   *  plan's surfaces, a single wall) only its sizes are here */
  stands: boolean;
  /** what it covers seen from above (m²); null without roof or floor */
  area: number | null;
  length: number;
  width: number;
  /** its middle (EPSG), its foot (m NHN), its reach (m) */
  at: { x: number; y: number; z: number; r: number };
  /** the buildings it stands in for */
  replaced: { count: number; names: string[] };
  /** the nearest standing ones, nearest first: the gap over the ground
   *  (m), the bearing from the design's middle (degrees) */
  near: (DesignNeighbour & { gap: number; bearing: number })[];
  /** the gap to the place asked for, null where none was */
  to: { gap: number; building: boolean } | null;
  /** the sun it takes, null where not asked */
  shade: DesignShade | null;
  /** its shadow on level ground at the minute asked, null with the sun
   *  down and where not asked */
  shadow: Shadow | null;
  /** tiles round it, or their footprints, were not all there: what stands
   *  on them is missing */
  incomplete: boolean;
}

export interface DesignShade {
  day: string;
  /** buildings whose facades were looked at, and of them those that lose
   *  and gain half an hour and more somewhere */
  looked: number;
  losing: number;
  gaining: number;
  /** the hardest hit, the most hours lost first */
  buildings: (DesignNeighbour & { gap: number; sun: BuildingSun })[];
}

/** What is asked of the scene. */
export interface DesignAsk {
  /** the day whose sun is counted ("2027-03-21") and the minute (since
   *  midnight) its shadow is asked at; null: none */
  sun: { day: string; minutes: number } | null;
  /** a place (EPSG) the gap is measured to */
  to: { x: number; y: number } | null;
}
