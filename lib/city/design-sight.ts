/**
 * Sight lines from where one stands (ADR 0054): for each of the site's
 * landmarks in reach, from what height above its foot it is seen today —
 * past the loaded buildings and the ground — and with the loaded design
 * in the way too. A landmark is sampled as a vertical line at its point,
 * each ray stopped `margin` short of it (its own walls do not hide it).
 * What the rays meet is the caller's (the scene's BVHs, the ground); this
 * module only aims them and counts. No THREE, no DOM.
 */

import type { SitePoint } from "./ask-view";
import { whole } from "./card-lines";
import { clamp } from "./math";

export interface SightTarget {
  name: string;
  x: number;
  y: number;
  /** its foot's height a.s.l. (m) */
  foot: number;
  /** its height over its foot (m) */
  height: number;
  /** how short of its point a ray stops (m) */
  margin: number;
}

/** A landmark as the site and the twin's knowledge name it: its point,
 *  its height, and where known its ground (`z`) and its footprint's
 *  reach (`r`, lib/city/wissen-read.ts). */
export interface SightPlace {
  name: string;
  x: number;
  y: number;
  h: number;
  z?: number;
  r?: number;
}

/** A ray stops at a footprint's reach, but no nearer than this nor
 *  farther (m): a courtyard's reach is not its walls'. */
const MARGIN_RANGE: readonly [number, number] = [15, 60];
/** How short of its point a ray stops where the reach is not known (m). */
const MARGIN_M = 25;
/** The farthest landmark asked (m), and how many, nearest first. */
const REACH_M = 4000;
const MOST = 8;
/** Samples up a landmark at most (its step at least 1 m). */
const SAMPLES = 60;

export interface SightLine {
  name: string;
  /** from the eye, over the ground (m) */
  distance: number;
  /** the lowest height over its foot seen today (m), null: hidden */
  today: number | null;
  /** the same with the design in the way */
  withDesign: number | null;
  /** how much less of its height is seen with the design (m) */
  lost: number;
}

/** What stands between two points: today's buildings, the ground, the
 *  design. */
export type SightBlockers = Record<
  "city" | "ground" | "design",
  (from: SitePoint, to: SitePoint) => boolean
>;

/** The places as targets: each on the loaded ground under it, else on
 *  the ground the twin knows for it; one with neither is left out. */
export function sightTargets(
  places: readonly SightPlace[],
  heightAt: (x: number, y: number) => number | null
): SightTarget[] {
  return places.flatMap((p) => {
    const foot = heightAt(p.x, p.y) ?? p.z ?? null;
    if (foot === null || !(p.h > 0)) {
      return [];
    }
    const margin = p.r === undefined ? MARGIN_M : clamp(p.r, ...MARGIN_RANGE);
    return [{ name: p.name, x: p.x, y: p.y, foot, height: p.h, margin }];
  });
}

/** The heights over its foot a landmark is sampled at, bottom first. */
function sampleHeights(height: number): number[] {
  const step = Math.max(1, height / SAMPLES);
  const out: number[] = [];
  for (let h = 0; h < height; h += step) {
    out.push(h);
  }
  out.push(height);
  return out;
}

/** The point `margin` short of `to` on the way from `from`. */
function shortOf(from: SitePoint, to: SitePoint, margin: number): SitePoint {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dy, dz);
  const keep = length > margin ? (length - margin) / length : 0;
  return {
    x: from.x + dx * keep,
    y: from.y + dy * keep,
    z: from.z + dz * keep,
  };
}

/** One landmark's sight line from `eye`. */
function sightLine(
  eye: SitePoint,
  target: SightTarget,
  distance: number,
  blockers: SightBlockers
): SightLine {
  const heights = sampleHeights(target.height);
  let today: number | null = null;
  let withDesign: number | null = null;
  let hiddenByDesign = 0;
  let overGround = false;
  for (const h of heights) {
    const to = shortOf(
      eye,
      { x: target.x, y: target.y, z: target.foot + h },
      target.margin
    );
    if (blockers.city(eye, to)) {
      continue;
    }
    // the ray after one that clears the ground runs above it all the way:
    // the long march over the ground is not walked again
    overGround ||= !blockers.ground(eye, to);
    if (!overGround) {
      continue;
    }
    today ??= h;
    if (blockers.design(eye, to)) {
      hiddenByDesign += 1;
    } else {
      withDesign ??= h;
    }
  }
  return {
    name: target.name,
    distance,
    today,
    withDesign,
    lost: (hiddenByDesign / heights.length) * target.height,
  };
}

/** The sight lines from `eye` to the landmarks in reach, nearest first. */
export function sightLines(
  eye: SitePoint,
  targets: readonly SightTarget[],
  blockers: SightBlockers
): SightLine[] {
  return targets
    .map((target) => ({
      target,
      distance: Math.hypot(target.x - eye.x, target.y - eye.y),
    }))
    .filter(
      ({ target, distance }) =>
        distance > target.margin * 2 && distance <= REACH_M
    )
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MOST)
    .map(({ target, distance }) => sightLine(eye, target, distance, blockers));
}

/** What the design changes on a sight line, in words: "mit dem Entwurf
 *  unverändert", "… 8 m weniger zu sehen, ab 47 m", "… ganz verdeckt";
 *  "" where it is hidden today. */
export function sightChange(line: SightLine): string {
  if (line.today === null) {
    return "";
  }
  if (line.withDesign === null) {
    return "mit dem Entwurf ganz verdeckt";
  }
  const lost = Math.round(line.lost);
  if (lost < 1) {
    return "mit dem Entwurf unverändert";
  }
  return `mit dem Entwurf ${whole.format(lost)} m weniger zu sehen, ab ${whole.format(line.withDesign)} m`;
}

/** "heute ab 47 m über dem Fuß zu sehen" / "heute verdeckt". */
export function sightToday(line: SightLine): string {
  if (line.today === null) {
    return "heute verdeckt";
  }
  if (line.today < 1) {
    return "heute vom Fuß an zu sehen";
  }
  return `heute ab ${whole.format(line.today)} m über dem Fuß zu sehen`;
}
