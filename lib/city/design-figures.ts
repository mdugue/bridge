/**
 * What the scene measures of a loaded design and its neighbours (ADR
 * 0054): plain figures, metres and hours, that cross from the scene's
 * worker to the page (app/_components/design-study.ts makes them,
 * design-answer.ts words them for the model). No triangle is among them.
 */
import type { BuildingSun } from "./design-shade";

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
  /** what it covers seen from above (m²); null for surfaces alone */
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
  /** tiles round it were not all there: what stands on them is missing */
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
  /** the day whose sun is counted ("2027-03-21"), null: none */
  day: string | null;
  /** a place (EPSG) the gap is measured to */
  to: { x: number; y: number } | null;
}
