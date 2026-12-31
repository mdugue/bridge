/**
 * Where a flight comes down (ADR 0071): a landing never ends with the nose
 * against a wall. The ground right below gets the heading nearest the
 * flight's own that has room ahead; a facade the visitor zoomed onto gets
 * a place before it with air round it and the front in view. No THREE, no
 * DOM: the scene answers what is free and how far one sees
 * (camera-pose.ts).
 */
import { clamp } from "./math";
import { DEG2RAD } from "./pose";

/** What the landing asks the city. */
export interface LandingProbe {
  /** someone can stand at world (x, z) */
  isFree: (x: number, z: number) => boolean;
  /** m a stander at (x, z) sees along a heading (rad) before a building,
   *  at most `far` */
  roomAhead: (x: number, z: number, heading: number, far: number) => number;
}

/** What a landing stands before: a point of a wall, or a whole building
 *  round its middle. */
export interface LandingFront {
  x: number;
  z: number;
  /** how high it is (m): a tall one is seen from farther off */
  height?: number;
  /** m from (x, z) to its own outermost wall along world (dx, dz), a unit
   *  vector (`wallsRound`); none: (x, z) is on the wall */
  wallAt?: (dx: number, dz: number) => number;
  /** a heading (rad) that looks square onto one of its sides */
  square?: number;
}

/** A place to stand, and the heading to look along (rad). */
export interface LandingSpot {
  /** m to the wall it stands before */
  away: number;
  x: number;
  z: number;
  heading: number;
  /** the front it was chosen for is in view */
  facing: boolean;
}

/** Turns off the flight's heading that are tried, the nearest first (deg). */
const TURNS = [
  0, 15, -15, 30, -30, 50, -50, 75, -75, 105, -105, 140, -140, 180,
];
/** m of room ahead that are enough. */
const ROOM_M = 30;
/** deg of turning that weigh as much as all of that room. */
const TURN_WEIGHT_DEG = 260;

/** The heading (rad) nearest `heading` that has room in front of it. */
export function openHeading(
  probe: LandingProbe,
  x: number,
  z: number,
  heading: number
): number {
  let best = { heading, score: Number.NEGATIVE_INFINITY };
  for (const turn of TURNS) {
    const h = heading + turn * DEG2RAD;
    const room = probe.roomAhead(x, z, h, ROOM_M);
    const score = room / ROOM_M - Math.abs(turn) / TURN_WEIGHT_DEG;
    if (score > best.score) {
      best = { heading: h, score };
    }
    if (turn === 0 && room >= ROOM_M) {
      break;
    }
  }
  return best.heading;
}

/** Rings round the front (m) and places on each. */
const RINGS = [8, 11, 14, 17, 20, 26, 32, 38, 44];
const PER_RING = 16;
/** m short of the front one may stop seeing it (a bay, a step). */
const SIGHT_SLACK_M = 4;
/** The places whose surroundings are looked at, the most promising ones,
 *  and how far that look goes. */
const AIR_PLACES = 8;
const AIR_WAYS = 8;
const AIR_M = 12;
/** What that air weighs: a walker let down wants some; to see a building
 *  one steps back to the wall across the street. */
const AIR_WEIGHT = 1.2;
const AIR_WEIGHT_BUILDING = 0.4;

/** A front this high (m) is seen from the rings as they are; a higher one
 *  from farther off, up to twice. */
const FRONT_HIGH_M = 20;

/** What a place weighs that is far enough off to see a building whole. */
const WHOLE_WEIGHT = 0.8;
/** What a place weighs that looks square onto a side, not at a corner. */
const SQUARE_WEIGHT = 0.6;
/** rad of turning that weigh as much as the front in view: little for a
 *  wall one flies onto, much for a building asked for, whose better side
 *  may be the other one. */
const TURN_WEIGHT = 5;
const TURN_WEIGHT_BUILDING = 14;

/** The way from one bearing to another, 0…π. */
function turnBetween(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

/** 1 square onto a side, 0 onto a corner; 0 where no side is known. */
function squareness(heading: number, square: number | undefined): number {
  return square === undefined
    ? 0
    : 1 - Math.abs(Math.sin(2 * (heading - square)));
}

/**
 * A place before `front` to see it from: free, the front in view, near but
 * not at its foot, with little to turn and air round it. Null when nothing
 * near is free.
 */
export function placeBefore(
  probe: LandingProbe,
  front: LandingFront,
  heading: number
): LandingSpot | null {
  const turnWeight = front.height ? TURN_WEIGHT_BUILDING : TURN_WEIGHT;
  const airWeight = front.height ? AIR_WEIGHT_BUILDING : AIR_WEIGHT;
  const off = clamp((front.height ?? 0) / FRONT_HIGH_M, 1, 2);
  // the way out from a side is the way that looks onto it, turned round
  const start = (front.square ?? 0) + Math.PI / 2;
  const places: (LandingSpot & { score: number })[] = [];
  for (let i = 0; i < PER_RING; i += 1) {
    const a = start + (i * 2 * Math.PI) / PER_RING;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const wall = front.wallAt?.(dx, dz) ?? 0;
    for (const r of RINGS) {
      const away = r * off;
      const x = front.x + dx * (wall + away);
      const z = front.z + dz * (wall + away);
      if (!probe.isFree(x, z)) {
        continue;
      }
      const towards = Math.atan2(front.x - x, z - front.z);
      const facing =
        probe.roomAhead(x, z, towards, away) > away - SIGHT_SLACK_M;
      places.push({
        away,
        x,
        z,
        heading: towards,
        facing,
        score:
          (facing ? 1 : 0) +
          Math.min(r, 20) / 25 -
          r / 120 -
          turnBetween(towards, heading) / turnWeight +
          SQUARE_WEIGHT * squareness(towards, front.square) +
          (front.height ? WHOLE_WEIGHT * Math.min(away / front.height, 1) : 0),
      });
    }
  }
  places.sort((a, b) => b.score - a.score);
  let best: (LandingSpot & { score: number }) | null = null;
  for (const place of places.slice(0, AIR_PLACES)) {
    let air = 0;
    for (let k = 0; k < AIR_WAYS; k += 1) {
      const way = (k * 2 * Math.PI) / AIR_WAYS;
      air += probe.roomAhead(place.x, place.z, way, AIR_M) / AIR_M / AIR_WAYS;
    }
    const score = place.score + air * airWeight;
    if (!best || score > best.score) {
      best = { ...place, score };
    }
  }
  if (!best) {
    return null;
  }
  const { away, x, z, facing } = best;
  return {
    away,
    x,
    z,
    facing,
    heading: facing ? best.heading : openHeading(probe, x, z, heading),
  };
}

/**
 * How far a building's own outermost wall is from (cx, cz) along a way:
 * `positions` are its triangles in world space (non-indexed, as an
 * outline is drawn from them). 0 along a way it does not reach.
 */
export function wallsRound(
  positions: ArrayLike<number>,
  cx: number,
  cz: number
): (dx: number, dz: number) => number {
  return (dx, dz) => {
    let reach = 0;
    for (let i = 0; i + 8 < positions.length; i += 9) {
      for (let e = 0; e < 3; e += 1) {
        const p = i + e * 3;
        const q = i + ((e + 1) % 3) * 3;
        const px = positions[p] - cx;
        const pz = positions[p + 2] - cz;
        const ex = positions[q] - cx - px;
        const ez = positions[q + 2] - cz - pz;
        const across = dx * ez - dz * ex;
        // where the way crosses the edge, and how far along the edge
        const along = (px * ez - pz * ex) / across;
        const share = (px * dz - pz * dx) / across;
        if (across !== 0 && share >= 0 && share <= 1 && along > reach) {
          reach = along;
        }
      }
    }
    return reach;
  };
}
