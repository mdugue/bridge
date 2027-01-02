/**
 * Sight lines from where one stands (ADR 0054): for each of the site's
 * landmarks in reach, from what height above its foot it is seen today —
 * past the loaded buildings and the ground — and with each of the loaded
 * designs in the way too. A landmark is sampled as a vertical line at its
 * point, each ray stopped `margin` short of it (its own walls do not hide
 * it). What the rays meet is the caller's (the scene's BVHs, the ground);
 * this module only aims them and counts, and can be stopped between two
 * samples: the scene works a walk's sight lines off in small portions
 * (design-sight-watch.ts). No THREE, no DOM.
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

/** Whether something stands between two points. */
export type SightBlocker = (from: SitePoint, to: SitePoint) => boolean;

/** What stands between two points: today's buildings, the ground, the
 *  design. */
export type SightBlockers = Record<"city" | "ground" | "design", SightBlocker>;

/** What a design leaves of a landmark: the lowest height over its foot
 *  seen past it (null: none), and how much less of it is seen (m). */
export interface SightPast {
  from: number | null;
  lost: number;
}

/** One landmark from one eye: today, and past each design. */
export interface SightStudy {
  name: string;
  /** from the eye, over the ground (m) */
  distance: number;
  /** the lowest height over its foot seen today (m), null: hidden */
  today: number | null;
  designs: SightPast[];
}

/** The sight lines past every loaded design, as the scene reports them
 *  while the page asks: `names` are the designs' files, in the order of
 *  each study's `designs`. */
export interface SightView {
  /** where they were worked out from */
  eye: SitePoint;
  names: string[];
  studies: SightStudy[];
}

/** How far apart two eyes are still one standpoint (m). */
export const SAME_EYE_M = 0.5;

export const sameEye = (a: SitePoint, b: SitePoint): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= SAME_EYE_M;

/** `next` with what `before` knew of designs the scene no longer holds,
 *  where both were worked out from one standpoint: a phone holds one, and
 *  who leafs through them fills the comparison. */
export function joinSight(
  before: SightView | null,
  next: SightView
): SightView {
  if (!before || !sameEye(before.eye, next.eye)) {
    return next;
  }
  const gone = [...before.names.entries()].filter(
    ([, name]) => !next.names.includes(name)
  );
  const known = new Map(before.studies.map((s) => [s.name, s]));
  if (gone.length === 0 || next.studies.some((s) => !known.has(s.name))) {
    return next;
  }
  return {
    eye: next.eye,
    names: [...next.names, ...gone.map(([, name]) => name)],
    studies: next.studies.map((s) => ({
      ...s,
      designs: [
        ...s.designs,
        ...gone.flatMap(([k]) => known.get(s.name)?.designs[k] ?? []),
      ],
    })),
  };
}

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

/** One landmark from `eye`, a pause after each of its samples. */
function* studyOf(
  eye: SitePoint,
  target: SightTarget,
  distance: number,
  city: SightBlocker,
  ground: SightBlocker,
  designs: readonly SightBlocker[]
): Generator<undefined, SightStudy> {
  const heights = sampleHeights(target.height);
  let today: number | null = null;
  const past = designs.map(() => ({ from: null as number | null, hidden: 0 }));
  let overGround = false;
  for (const h of heights) {
    yield;
    const to = shortOf(
      eye,
      { x: target.x, y: target.y, z: target.foot + h },
      target.margin
    );
    if (city(eye, to)) {
      continue;
    }
    // the ray after one that clears the ground runs above it all the way:
    // the long march over the ground is not walked again
    overGround ||= !ground(eye, to);
    if (!overGround) {
      continue;
    }
    today ??= h;
    for (const [k, design] of designs.entries()) {
      if (design(eye, to)) {
        past[k].hidden += 1;
      } else {
        past[k].from ??= h;
      }
    }
  }
  return {
    name: target.name,
    distance,
    today,
    designs: past.map(({ from, hidden }) => ({
      from,
      lost: (hidden / heights.length) * target.height,
    })),
  };
}

/**
 * The landmarks in reach of `eye`, nearest first, past each design: work
 * that can rest between any two rays.
 * @yields {undefined} where it can rest
 */
export function* sightStudies(
  eye: SitePoint,
  targets: readonly SightTarget[],
  blockers: {
    city: SightBlocker;
    ground: SightBlocker;
    designs: readonly SightBlocker[];
  }
): Generator<undefined, SightStudy[]> {
  const near = targets
    .map((target) => ({
      target,
      distance: Math.hypot(target.x - eye.x, target.y - eye.y),
    }))
    .filter(
      ({ target, distance }) =>
        distance > target.margin * 2 && distance <= REACH_M
    )
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MOST);
  const out: SightStudy[] = [];
  for (const { target, distance } of near) {
    out.push(
      yield* studyOf(
        eye,
        target,
        distance,
        blockers.city,
        blockers.ground,
        blockers.designs
      )
    );
  }
  return out;
}

/** The sight lines from `eye` to the landmarks in reach, nearest first,
 *  in one go. */
export function sightLines(
  eye: SitePoint,
  targets: readonly SightTarget[],
  blockers: SightBlockers
): SightLine[] {
  const run = sightStudies(eye, targets, {
    ...blockers,
    designs: [blockers.design],
  });
  let step = run.next();
  while (!step.done) {
    step = run.next();
  }
  return step.value.map(({ name, distance, today, designs: [past] }) => ({
    name,
    distance,
    today,
    withDesign: past.from,
    lost: past.lost,
  }));
}

/** Where a landmark begins to be seen, short: "frei", "ab 47 m",
 *  "verdeckt". */
export function seenFrom(h: number | null): string {
  if (h === null) {
    return "verdeckt";
  }
  return h < 1 ? "frei" : `ab ${whole.format(h)} m`;
}

/** What a design does to a landmark that is seen today, short. `loses`:
 *  there is less of it to see. */
export interface SightWord {
  loses: boolean;
  word: string;
  /** from where it is still seen, where that is not from its foot: "ab
   *  47 m" */
  rest: string;
}

/** What the design at `k` does to a landmark, null where the scene has not
 *  worked that one out. */
export function sightWord(study: SightStudy, k: number): SightWord | null {
  const past = study.designs.at(k);
  if (k < 0 || !past) {
    return null;
  }
  const lost = Math.round(past.lost);
  if (past.from === null) {
    return { loses: true, word: "ganz verdeckt", rest: "" };
  }
  return lost < 1
    ? { loses: false, word: "wie heute", rest: "" }
    : {
        loses: true,
        word: `${whole.format(lost)} m verdeckt`,
        rest: past.from < 1 ? "" : seenFrom(past.from),
      };
}

/** The landmark the design at `k` takes the most of, or that it takes
 *  none, in a few words; "" where the scene has not worked it out. */
export function sightSummary(
  studies: readonly SightStudy[],
  k: number
): string {
  const seen = studies.filter((s) => s.today !== null);
  if (k < 0 || studies.some((s) => !s.designs.at(k))) {
    return "";
  }
  const [worst] = seen.toSorted(
    (a, b) => b.designs[k].lost - a.designs[k].lost
  );
  const word = worst ? sightWord(worst, k) : null;
  if (word?.loses) {
    return `${worst.name}: ${word.word}`;
  }
  return seen.length > 0
    ? "verdeckt kein Wahrzeichen"
    : "kein Wahrzeichen zu sehen";
}
