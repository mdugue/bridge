/**
 * Where a flight comes down (ADR 0071): a landing never ends with the nose
 * against a wall. The ground right below gets the heading nearest the
 * flight's own that has room ahead; a facade the visitor zoomed onto gets
 * a place before it with air round it and the front in view. No THREE, no
 * DOM: the scene answers what is free and how far one sees
 * (camera-pose.ts).
 */
import { DEG2RAD } from "./pose";

/** What the landing asks the city. */
export interface LandingProbe {
  /** someone can stand at world (x, z) */
  isFree: (x: number, z: number) => boolean;
  /** m a stander at (x, z) sees along a heading (rad) before a building,
   *  at most `far` */
  roomAhead: (x: number, z: number, heading: number, far: number) => number;
}

/** A place to stand, and the heading to look along (rad). */
export interface LandingSpot {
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
const RINGS = [8, 14, 20, 26, 32, 38, 44];
const PER_RING = 16;
/** m short of the front one may stop seeing it (a bay, a step). */
const SIGHT_SLACK_M = 4;
/** The places whose surroundings are looked at, the most promising ones,
 *  and how far that look goes. */
const AIR_PLACES = 8;
const AIR_WAYS = 8;
const AIR_M = 12;

/** The way from one bearing to another, 0…π. */
function turnBetween(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

/**
 * A place before `front` to see it from: free, the front in view, near but
 * not at its foot, with little to turn and air round it. Null when nothing
 * near is free.
 */
export function placeBefore(
  probe: LandingProbe,
  front: { x: number; z: number },
  heading: number
): LandingSpot | null {
  const places: (LandingSpot & { score: number })[] = [];
  for (const r of RINGS) {
    for (let i = 0; i < PER_RING; i += 1) {
      const a = (i * 2 * Math.PI) / PER_RING;
      const x = front.x + Math.cos(a) * r;
      const z = front.z + Math.sin(a) * r;
      if (!probe.isFree(x, z)) {
        continue;
      }
      const towards = Math.atan2(front.x - x, z - front.z);
      const facing = probe.roomAhead(x, z, towards, r) > r - SIGHT_SLACK_M;
      places.push({
        x,
        z,
        heading: towards,
        facing,
        score:
          (facing ? 1 : 0) +
          Math.min(r, 20) / 25 -
          r / 120 -
          turnBetween(towards, heading) / 5,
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
    const score = place.score + air * 1.2;
    if (!best || score > best.score) {
      best = { ...place, score };
    }
  }
  if (!best) {
    return null;
  }
  const { x, z, facing } = best;
  return {
    x,
    z,
    facing,
    heading: facing ? best.heading : openHeading(probe, x, z, heading),
  };
}
