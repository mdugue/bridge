/**
 * Sight lines from where one stands (ADR 0054): for each of the site's
 * landmarks in reach, from what height above its foot it is seen today —
 * past the loaded buildings and the ground — and with the loaded design
 * in the way too. A landmark is sampled as a vertical line at its point,
 * each ray stopped `margin` short of it (its own walls do not hide it).
 * What the rays meet is the caller's (the scene's BVHs, the ground); this
 * module only aims them and counts. No THREE, no DOM.
 */

/** A point of the site: EPSG easting and northing, height a.s.l. (m). */
export interface SightPoint {
  x: number;
  y: number;
  z: number;
}

export interface SightTarget {
  name: string;
  x: number;
  y: number;
  /** its foot's height a.s.l. (m) */
  foot: number;
  /** its height over its foot (m) */
  height: number;
  /** how short of its point a ray stops (m), the options' where unset */
  margin?: number;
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

export interface SightLine {
  name: string;
  /** the landmark's point (EPSG) */
  x: number;
  y: number;
  /** from the eye, over the ground (m) */
  distance: number;
  /** its height over its foot (m) */
  height: number;
  /** the lowest height over its foot seen today (m), null: hidden */
  today: number | null;
  /** the same with the design in the way */
  withDesign: number | null;
  /** the share of its height seen today, and with the design (0…1) */
  shareToday: number;
  shareWithDesign: number;
}

export interface SightOptions {
  /** how short of the landmark's point a ray stops (m) */
  margin: number;
  /** the farthest landmark asked (m) */
  reach: number;
  /** how many landmarks, nearest first */
  most: number;
  /** samples up a landmark at most (its step at least 1 m) */
  samples: number;
}

export const SIGHT_DEFAULTS: SightOptions = {
  margin: 25,
  reach: 4000,
  most: 8,
  samples: 60,
};

/** What a ray between two points meets: today's city and ground, the
 *  design. Each says whether something stands between them. */
export interface SightBlockers {
  today: (from: SightPoint, to: SightPoint) => boolean;
  design: (from: SightPoint, to: SightPoint) => boolean;
}

/** The places as targets: each on the loaded ground under it, else on
 *  the ground the twin knows for it; one with neither is left out. */
export function sightTargets(
  places: readonly SightPlace[],
  heightAt: (x: number, y: number) => number | null
): SightTarget[] {
  const [least, most] = MARGIN_RANGE;
  return places.flatMap((p) => {
    const foot = heightAt(p.x, p.y) ?? p.z ?? null;
    if (foot === null || !(p.h > 0)) {
      return [];
    }
    const margin =
      p.r === undefined ? undefined : Math.min(most, Math.max(least, p.r));
    return [{ name: p.name, x: p.x, y: p.y, foot, height: p.h, margin }];
  });
}

/** The heights over its foot a landmark is sampled at, bottom first. */
function sampleHeights(height: number, samples: number): number[] {
  const step = Math.max(1, height / samples);
  const out: number[] = [];
  for (let h = 0; h < height; h += step) {
    out.push(h);
  }
  out.push(height);
  return out;
}

/** The point `margin` short of `to` on the way from `from`. */
function shortOf(from: SightPoint, to: SightPoint, margin: number): SightPoint {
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
  eye: SightPoint,
  target: SightTarget,
  distance: number,
  blockers: SightBlockers,
  options: SightOptions
): SightLine {
  const heights = sampleHeights(target.height, options.samples);
  const margin = target.margin ?? options.margin;
  let today: number | null = null;
  let withDesign: number | null = null;
  let seenToday = 0;
  let seenWith = 0;
  for (const h of heights) {
    const to = shortOf(
      eye,
      { x: target.x, y: target.y, z: target.foot + h },
      margin
    );
    if (blockers.today(eye, to)) {
      continue;
    }
    seenToday += 1;
    today ??= h;
    if (!blockers.design(eye, to)) {
      seenWith += 1;
      withDesign ??= h;
    }
  }
  return {
    name: target.name,
    x: target.x,
    y: target.y,
    distance,
    height: target.height,
    today,
    withDesign,
    shareToday: seenToday / heights.length,
    shareWithDesign: seenWith / heights.length,
  };
}

/** The sight lines from `eye` to the landmarks in reach, nearest first. */
export function sightLines(
  eye: SightPoint,
  targets: readonly SightTarget[],
  blockers: SightBlockers,
  options: SightOptions = SIGHT_DEFAULTS
): SightLine[] {
  return targets
    .map((target) => ({
      target,
      distance: Math.hypot(target.x - eye.x, target.y - eye.y),
    }))
    .filter(
      ({ target, distance }) =>
        distance > (target.margin ?? options.margin) * 2 &&
        distance <= options.reach
    )
    .sort((a, b) => a.distance - b.distance)
    .slice(0, options.most)
    .map(({ target, distance }) =>
      sightLine(eye, target, distance, blockers, options)
    );
}

const metre = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

/** What the design changes on a sight line, in words: "unverändert",
 *  "verdeckt 8 m mehr", "ganz verdeckt"; "" where it is hidden today. */
export function sightChange(line: SightLine): string {
  if (line.today === null) {
    return "";
  }
  if (line.withDesign === null) {
    return "mit dem Entwurf ganz verdeckt";
  }
  const lost = Math.round(
    (line.shareToday - line.shareWithDesign) * line.height
  );
  if (lost < 1) {
    return "mit dem Entwurf unverändert";
  }
  return `mit dem Entwurf ${metre.format(lost)} m weniger zu sehen, ab ${metre.format(line.withDesign)} m`;
}

/** "heute ab 47 m über dem Fuß zu sehen" / "heute verdeckt". */
export function sightToday(line: SightLine): string {
  if (line.today === null) {
    return "heute verdeckt";
  }
  if (line.today < 1) {
    return "heute vom Fuß an zu sehen";
  }
  return `heute ab ${metre.format(line.today)} m über dem Fuß zu sehen`;
}
