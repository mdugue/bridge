/**
 * The scene's stand-ins (ADR 0065): for each thing worth reaching in the
 * picture — a landmark, a pick, a place an answer named, a walk's stop —
 * an invisible element of the page over the canvas at the point where it
 * stands, so the HUD's behaviours (arrow keys by position, typing a name,
 * a screen reader, the agent bridge) reach into the 3D view; a loaded
 * design's stand-in is its handle, dragged to move it. This module
 * is the part without THREE or DOM: what a place is, which of those the
 * scene projected are kept, and what is said about them.
 */

/** What a stand-in stands for: its kind orders the ones kept. */
export type StandInKind = "design" | "pick" | "answer" | "stop" | "landmark";

/** A place the page asks the scene to place a stand-in for. */
export interface StandInPlace {
  /** stable across views: the same thing keeps its key (its focus) */
  key: string;
  kind: StandInKind;
  /** what it is called: the stand-in's name and what typing finds */
  label: string;
  /** site CRS (easting, northing) */
  x: number;
  y: number;
  /** the ground at its foot (m a.s.l.), where the page knows it */
  z?: number;
  /** its height above that ground (m), where known */
  h?: number;
  /** its footprint's radius (m), where known */
  r?: number;
}

/** A stand-in as the scene placed it. */
export interface StandInPoint {
  key: string;
  kind: StandInKind;
  label: string;
  /** where it stands on the canvas, 0…1 from its left and top edge */
  u: number;
  v: number;
  /** how far from the eye (m) */
  d: number;
  /** a design's: the ground (site CRS, m) its anchor crosses as it moves
   *  one canvas height right and down, on the level where it stands */
  ground?: StandInGround;
}

/** How the screen's axes lie on the ground at a point (site CRS, m per
 *  canvas height): a drag over the canvas becomes a move on the ground. */
export interface StandInGround {
  right: readonly [number, number];
  down: readonly [number, number];
}

/** What the scene reports of its stand-ins. */
export interface StandInView {
  /** the camera moves: the points are where the last still view had them */
  moving: boolean;
  points: StandInPoint[];
}

/** The most stand-ins on the page at once: a phone's DOM stays small. */
export const MAX_STAND_INS = 24;
/** The farthest a stand-in reaches (m): beyond it a thing is a speck. */
export const STAND_IN_REACH_M = 2500;
/** A stand-in this close to the canvas's edge is left out (0…1): half
 *  of it would hang outside. */
export const STAND_IN_EDGE = 0.02;
/** How tall a thing is taken to be where nobody said (m): a house. */
export const STAND_IN_DEFAULT_H = 12;
/** How far round its point a thing reaches where nobody said (m): what a
 *  sight line hits within it is the thing itself. */
export const STAND_IN_DEFAULT_R = 20;

const KIND_RANK: Record<StandInKind, number> = {
  design: 0,
  pick: 1,
  answer: 2,
  stop: 3,
  landmark: 4,
};

/** Two stand-ins of one name this close on the canvas (0…1) are one
 *  thing named twice — a landmark that is also picked. */
export const SAME_THING = 0.06;

/** Whether `a` is the thing `b` already stands for. */
const sameThing = (a: StandInPoint, b: StandInPoint) =>
  a.label.toLocaleLowerCase("de") === b.label.toLocaleLowerCase("de") &&
  Math.hypot(a.u - b.u, a.v - b.v) < SAME_THING;

/**
 * The stand-ins kept of those in view: a design's handle, what was picked, then what
 * an answer named, a walk's stops, the landmarks; within a kind the
 * nearest first. A thing named twice at one spot stands once (the more
 * wanted keeps it) — two trees both called „Baum“ stay two — and at most
 * `max` stand.
 */
export function chooseStandIns(
  points: readonly StandInPoint[],
  max: number = MAX_STAND_INS
): StandInPoint[] {
  const ordered = [...points].sort(
    (a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.d - b.d
  );
  const kept: StandInPoint[] = [];
  for (const point of ordered) {
    if (kept.some((k) => sameThing(point, k))) {
      continue;
    }
    kept.push(point);
    if (kept.length >= max) {
      break;
    }
  }
  return kept;
}

/** Whether a point on the canvas (0…1) lies far enough inside it. */
export function onCanvas(u: number, v: number): boolean {
  return (
    u >= STAND_IN_EDGE &&
    u <= 1 - STAND_IN_EDGE &&
    v >= STAND_IN_EDGE &&
    v <= 1 - STAND_IN_EDGE
  );
}

const sameGround = (a?: StandInGround, b?: StandInGround) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    [0, 1].every(
      (i) =>
        Math.abs(a.right[i] - b.right[i]) < 1e-3 &&
        Math.abs(a.down[i] - b.down[i]) < 1e-3
    ));

/** Two reports alike: the page's layer is left as it is. */
export function sameStandIns(a: StandInView | null, b: StandInView): boolean {
  if (!a || a.moving !== b.moving || a.points.length !== b.points.length) {
    return false;
  }
  return a.points.every((p, i) => {
    const q = b.points[i];
    return (
      p.key === q.key &&
      p.label === q.label &&
      Math.abs(p.u - q.u) < 1e-4 &&
      Math.abs(p.v - q.v) < 1e-4 &&
      sameGround(p.ground, q.ground)
    );
  });
}

/** What a screen reader hears when the view settles on new stand-ins. */
export function standInsSaid(count: number): string {
  if (count === 0) {
    return "Nichts Benanntes im Bild";
  }
  return count === 1 ? "1 Ort im Bild" : `${count} Orte im Bild`;
}

/** The places' keys and points, alike: the scene need not look again. */
export function placesKey(places: readonly StandInPlace[]): string {
  return places
    .map(
      (p) =>
        `${p.key}|${p.kind}|${p.label}|${p.x}|${p.y}|${p.z ?? ""}|${p.h ?? ""}|${p.r ?? ""}`
    )
    .join("\n");
}

/** The farthest a design's handle moves on the ground per canvas height
 *  (m): a sight line near the horizon would throw it kilometres. */
export const GROUND_SPAN_MAX_M = 2000;

/** Where a drag of (dx, dy) canvas heights takes a point on the ground:
 *  the change of its easting and northing (m). */
export function groundShift(
  ground: StandInGround,
  dx: number,
  dy: number
): [number, number] {
  return [
    ground.right[0] * dx + ground.down[0] * dy,
    ground.right[1] * dx + ground.down[1] * dy,
  ];
}

/** An arrow's nudge of `m` metres on the ground, along the screen axis
 *  (dx, dy signs) as it lies there: the same metres in every direction,
 *  however steeply the view looks at the ground. */
export function groundNudge(
  ground: StandInGround,
  dx: number,
  dy: number,
  m: number
): [number, number] {
  const [e, n] = groundShift(ground, Math.sign(dx), Math.sign(dy));
  const length = Math.hypot(e, n);
  return length > 0 ? [(e / length) * m, (n / length) * m] : [0, 0];
}
