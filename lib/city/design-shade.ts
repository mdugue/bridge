/**
 * What a loaded design takes of its neighbours' sun (ADR 0054): a day's
 * sun positions, points over the neighbours' facades, and at each the
 * hours of direct sun today and with the design. A point is in the sun
 * while the sun stands in front of its wall and nothing blocks the way to
 * it: the buildings of the twin, and today those the design stands in for,
 * with the design the design itself. What blocks is the caller's (the
 * scene's BVHs, app/_components/design-study.ts); this module aims the
 * rays and sums.
 *
 * The day and the least sun height are DIN EN 17037's for Germany
 * (21 March, 11°), its question a different one (a room's window on a
 * plan): this is no proof after the norm. Not counted: trees, the ground
 * (a hill before the sun), cloud, and the eave's overhang. No THREE, no
 * DOM.
 */
import { SITE_ZONE, zonedTime } from "./bike-counts";
import type { SitePoint } from "./ask-view";
import type { Steps } from "./build-steps";
import { inRing } from "./design-cover";
import type { Ring } from "./design-measure";
import { RAD2DEG } from "./pose";
import { sunDirectionEnu } from "./sun";

/** Below this the sun counts for none (degrees): the norm's least sun
 *  height for Germany. */
export const LEAST_SUN_DEG = 11;
/** A sun position every so many minutes: what the hours are exact to. */
export const STEP_MINUTES = 10;

/** One sun position of the day: toward the sun, and how long it stands
 *  for. */
export interface SunStep {
  /** minutes since midnight, the city's clock */
  minutes: number;
  /** the unit vector toward the sun: east, north, up */
  east: number;
  north: number;
  up: number;
}

/** A day ("2027-03-21") at the city's clock, as its instant at `minutes`
 *  since midnight. */
function instantOf(day: string, minutes: number): Date {
  const [y, m, d] = day.split("-").map(Number);
  return zonedTime(
    [y, m, d, Math.floor(minutes / 60), minutes % 60, 0],
    SITE_ZONE
  );
}

/** The day's sun positions that count, in the middle of each step. */
export function sunSteps(day: string, lat: number, lng: number): SunStep[] {
  const least = Math.sin(LEAST_SUN_DEG / RAD2DEG);
  const out: SunStep[] = [];
  for (let m = STEP_MINUTES / 2; m < 24 * 60; m += STEP_MINUTES) {
    const sun = sunDirectionEnu(instantOf(day, m), lat, lng);
    if (sun.up >= least) {
      out.push({ minutes: m, ...sun });
    }
  }
  return out;
}

/** A point just before a neighbour's wall. */
export interface FacadePoint extends SitePoint {
  /** the wall's outward direction (east, north) */
  nx: number;
  ny: number;
  /** the wall it stands for (m²) */
  area: number;
}

/** How far before its wall a point stands (m): clear of the model's own
 *  rounding, nearer than any neighbour. */
const OFF_WALL_M = 0.3;
/** A point for about so much wall along the outline and up it (m), and
 *  the most rows up a tall one. */
const ALONG_M = 3;
const UP_M = 3;
const MOST_ROWS = 10;

/** An outline's sides, and its length round. */
function sidesOf(ring: Ring) {
  const sides = ring.flatMap(([x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length];
    const length = Math.hypot(x1 - x0, y1 - y0);
    return length > 0 ? [{ x0, y0, x1, y1, length }] : [];
  });
  return { sides, round: sides.reduce((sum, s) => sum + s.length, 0) };
}

/** Points over the walls that stand on a building's outlines: every
 *  `ALONG_M` along each, whatever the length of its sides, and every
 *  `UP_M` up to the eaves. An outline inside another is a courtyard's:
 *  its walls look into it. */
export function facadePoints(
  rings: readonly Ring[],
  base: number,
  eaves: number
): FacadePoint[] {
  const rows = Math.min(MOST_ROWS, Math.max(1, Math.round(eaves / UP_M)));
  return rings.flatMap((ring, own) => {
    const { sides, round } = sidesOf(ring);
    if (!(round > 0 && eaves > 0)) {
      return [];
    }
    const twice = sides.reduce((sum, s) => sum + s.x0 * s.y1 - s.x1 * s.y0, 0);
    const [[cx, cy]] = ring;
    const yard =
      rings.filter((r, i) => i !== own && inRing(r, cx, cy)).length % 2 === 1;
    const out = twice > 0 === yard ? -1 : 1;
    const columns = Math.max(3, Math.round(round / ALONG_M));
    const area = (round / columns) * (eaves / rows);
    const points: FacadePoint[] = [];
    let side = 0;
    let before = 0;
    for (let c = 0; c < columns; c += 1) {
      const at = ((c + 0.5) * round) / columns;
      while (at > before + sides[side].length && side < sides.length - 1) {
        before += sides[side].length;
        side += 1;
      }
      const { x0, y0, x1, y1, length } = sides[side];
      const t = (at - before) / length;
      const nx = (out * (y1 - y0)) / length;
      const ny = (-out * (x1 - x0)) / length;
      for (let r = 0; r < rows; r += 1) {
        points.push({
          x: x0 + (x1 - x0) * t + nx * OFF_WALL_M,
          y: y0 + (y1 - y0) * t + ny * OFF_WALL_M,
          z: base + ((r + 0.5) * eaves) / rows,
          nx,
          ny,
          area,
        });
      }
    }
    return points;
  });
}

/** What blocks the way from a point to the sun: a building that stands
 *  today and with the design, one the design stands in for, the design. */
export type SunBlockers = Record<
  "city" | "design" | "replaced",
  (from: SitePoint, sun: SunStep) => boolean
>;

/** The upright cylinder what changes stands in: the design, and what it
 *  stands in for. A way to the sun that misses it changes nothing. */
export interface ChangeReach {
  x: number;
  y: number;
  r: number;
  /** its top (m a.s.l.) */
  top: number;
}

/** Whether the way from `p` to the sun may meet the cylinder. */
function mayMeet(p: SitePoint, sun: SunStep, reach: ChangeReach): boolean {
  const flat = Math.hypot(sun.east, sun.north);
  const dx = reach.x - p.x;
  const dy = reach.y - p.y;
  if (flat < 1e-6) {
    return Math.hypot(dx, dy) <= reach.r && p.z <= reach.top;
  }
  const ux = sun.east / flat;
  const uy = sun.north / flat;
  const along = dx * ux + dy * uy;
  if (along < -reach.r || Math.abs(dx * uy - dy * ux) > reach.r) {
    return false;
  }
  return p.z + (Math.max(0, along - reach.r) * sun.up) / flat <= reach.top;
}

/** One point's day: its hours of sun today and with the design. */
interface PointSun {
  today: number;
  withDesign: number;
  /** the steps the design takes its sun in */
  taken: number[];
}

const HOURS = STEP_MINUTES / 60;

/** A point's day; null where the design changes nothing at it. */
function pointSun(
  p: FacadePoint,
  steps: readonly SunStep[],
  reach: ChangeReach,
  blocked: SunBlockers
): PointSun | null {
  const facing = steps.filter((s) => s.east * p.nx + s.north * p.ny > 0);
  const near = facing.map((s) => {
    const may = mayMeet(p, s, reach);
    return {
      design: may && blocked.design(p, s),
      replaced: may && blocked.replaced(p, s),
    };
  });
  if (near.every((n) => n.design === n.replaced)) {
    return null;
  }
  const out: PointSun = { today: 0, withDesign: 0, taken: [] };
  for (const [i, s] of facing.entries()) {
    const { design, replaced } = near[i];
    if ((design && replaced) || blocked.city(p, s)) {
      continue;
    }
    out.today += replaced ? 0 : HOURS;
    out.withDesign += design ? 0 : HOURS;
    if (design) {
      out.taken.push(s.minutes);
    }
  }
  return out.today === out.withDesign && out.taken.length === 0 ? null : out;
}

/** A change at a point counts from here on (hours): the steps' own
 *  coarseness is below it. */
export const COUNTS_HOURS = 0.5;

/** What the design changes of one building's sun. */
export interface BuildingSun {
  /** its hardest hit point: hours of direct sun today, with the design */
  today: number;
  withDesign: number;
  /** the wall that loses, and that gains, `COUNTS_HOURS` or more (m²) */
  lostArea: number;
  gainedArea: number;
  /** when the design's shadow lies on most of it (minutes since
   *  midnight), null where it takes no sun */
  darkest: number | null;
}

/** How much a point's hours lost (won: below 0) tell of its building: any
 *  loss before any gain, then the larger. */
const weight = (lost: number) => (lost > 0 ? 24 + lost : -lost);

/** One building's facades over the day; null where nothing that counts
 *  changes. Yields between points: `inSlices` gives the thread back. */
export function* buildingSun(
  points: readonly FacadePoint[],
  steps: readonly SunStep[],
  reach: ChangeReach,
  blocked: SunBlockers
): Steps<BuildingSun | null> {
  const out: BuildingSun = {
    today: 0,
    withDesign: 0,
    lostArea: 0,
    gainedArea: 0,
    darkest: null,
  };
  let worst = 0;
  const shaded = new Map<number, number>();
  for (const p of points) {
    yield;
    const day = pointSun(p, steps, reach, blocked);
    if (!day) {
      continue;
    }
    const lost = day.today - day.withDesign;
    if (lost >= COUNTS_HOURS) {
      out.lostArea += p.area;
    } else if (lost <= -COUNTS_HOURS) {
      out.gainedArea += p.area;
    }
    for (const m of day.taken) {
      shaded.set(m, (shaded.get(m) ?? 0) + p.area);
    }
    if (weight(lost) > weight(worst)) {
      worst = lost;
      out.today = day.today;
      out.withDesign = day.withDesign;
    }
  }
  if (out.lostArea === 0 && out.gainedArea === 0) {
    return null;
  }
  const dark = [...shaded].toSorted((a, b) => b[1] - a[1] || a[0] - b[0]);
  out.darkest = dark[0]?.[0] ?? null;
  return out;
}

/** A shadow on level ground at one instant. */
export interface Shadow {
  /** the sun's height (degrees) */
  sun: number;
  /** how far the shadow of a point `height` m up falls (m) */
  length: number;
  /** the bearing it falls toward (degrees from north) */
  toward: number;
}

/** The shadow of something `height` m tall at `minutes` on `day`; null
 *  with the sun down. */
export function shadowAt(
  height: number,
  day: string,
  minutes: number,
  lat: number,
  lng: number
): Shadow | null {
  const s = sunDirectionEnu(instantOf(day, minutes), lat, lng);
  if (s.up <= 0) {
    return null;
  }
  const flat = Math.hypot(s.east, s.north);
  return {
    sun: Math.asin(s.up) * RAD2DEG,
    length: (height * flat) / s.up,
    toward: (Math.atan2(-s.east, -s.north) * RAD2DEG + 360) % 360,
  };
}
