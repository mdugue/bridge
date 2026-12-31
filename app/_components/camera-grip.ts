/**
 * What a hand on the canvas does to the walk/fly camera (ADR 0071), one of
 * camera-pose.ts's parts beside the movement (fps-movement.ts) and the
 * glides (camera-flight.ts).
 *
 * - The first hand grips the city: in the air what was grabbed stays under
 *   the pointer. Steep onto the ground the camera slides over it at its
 *   height; on a facade, or in a flat view, it slides along the picture's
 *   plane, so pulling down climbs. On foot, and where the hand met the sky,
 *   it turns the view, the direction under the pointer staying there while
 *   the hand is slow and running ahead of a swipe.
 * - The second hand (`turn`: the right button, two fingers) circles and
 *   tilts round what it grabbed; what is there stays put on the screen.
 * - Let go in motion, the last movement coasts on and fades; any touch,
 *   key or glide stops it at once. Never where the visitor asked for
 *   reduced motion.
 */
import { Euler, Vector3 } from "three/webgpu";
import type { PerspectiveCamera } from "three/webgpu";
import { clamp } from "@/lib/city/math";
import { clampPitch, DEG2RAD, PITCH_LIMIT } from "@/lib/city/pose";

/** A screen point in normalised device coordinates (−1…1, y up). */
export interface Ndc {
  x: number;
  y: number;
}

/** One step of a drag: where the pointer is now, and what it did. */
export interface GripStep extends Ndc {
  /** CSS px since the last step, y down */
  dx: number;
  dy: number;
  /** ms since the last step */
  ms: number;
}

/** The first thing along a ray from the camera. */
export interface GripHit {
  distance: number;
  /** a building's surface, not the ground */
  building: boolean;
}

export interface CameraGripOptions {
  /** the first thing along a world ray from the camera; null: the sky */
  hitAlong: (direction: Vector3) => GripHit | null;
  /** ground elevation (world Y) under world (x, z) */
  groundAt: (x: number, z: number) => number;
  /** moves the camera by a step in the air: walls stop it, roofs and the
   *  ground lift it */
  moveBy: (by: Vector3) => void;
  /** lifts the camera out of what it stands in now */
  keepClear: () => void;
  /** the visitor asked for reduced motion: nothing coasts */
  calm: () => boolean;
}

export interface CameraGrip {
  /** A hand takes hold at `at`; `lookOnly`: it can only turn the view (on
   *  foot, or while a glide carries the camera). */
  grab: (at: Ndc, hand: "first" | "second", lookOnly: boolean) => void;
  drag: (step: GripStep) => void;
  /** The camera moved meanwhile: what is held comes along with the keys'
   *  part (`by`) and is nearer by the zoom's (`zoomed`). */
  carry: (by: Vector3, zoomed: Vector3) => void;
  /** The camera goes elsewhere under the hand (a landing, a jump): what it
   *  held is left behind, and from here on it looks about. */
  loosen: () => void;
  /** The hand lets go, `stillMs` after it last moved. */
  release: (stillMs: number) => void;
  /** Turns the view on the spot (rad, + to the left and up), within the
   *  pitch it may have, never rolled. */
  turnView: (yaw: number, pitch: number) => void;
  /** What a turn at `at` goes round: what stands there, else what the
   *  middle of the picture looks at, else a point ahead of it. */
  pivotAt: (at: Ndc) => Vector3;
  /** Turns (rad, + to the left) and tilts (rad, + up) round a world point. */
  orbit: (pivot: Vector3, turn: number, tilt: number) => void;
  /** Turns by `turn` rad round `pivot` over `seconds`, eased. */
  swing: (pivot: Vector3, turn: number, seconds: number) => void;
  /** Circles `pivot` at `rate` rad/s until something stops it; not where
   *  the visitor asked for reduced motion. */
  circle: (pivot: Vector3, rate: number) => void;
  /** Whatever goes on by itself (coasting, a swing, a circle) ends. */
  stop: () => void;
  /** Advances what goes on by itself by `dt` seconds. */
  step: (dt: number) => void;
}

/** s — a released drag's speed fades with this time constant. */
const COAST_TAU = 0.26;
/** ms of a drag's end its coasting speed is read from… */
const TRAIL_MS = 90;
/** …unless the hand stood still this long before it let go (ms). */
const STILL_MS = 50;
/** What is left to coast below this (rad, or share of a metre) is over. */
const COAST_END_RAD = 5e-4;
const COAST_END_M = 0.01;

/** A ray at least this steep (its fall per metre) onto the ground slides
 *  over it; a flatter one slides along the picture. */
const SLIDE_FALL = 0.12;
/** The ground slide's ray at its flattest, and its reach (m): towards the
 *  horizon the ground runs away under the pointer. */
const SLIDE_MIN_FALL = 0.05;
const SLIDE_FAR_M = 1500;

/** The look runs ahead of a swipe: from this speed (CSS px/ms)… */
const SWIPE_FROM = 0.35;
/** …over this range up to `1 + SWIPE_GAIN` times the hand's own way. */
const SWIPE_RANGE = 1.4;
const SWIPE_GAIN = 1.4;

/** rad per CSS px the second hand turns and tilts by. */
export const ORBIT_TURN_PER_PX = 0.3 * DEG2RAD;
export const ORBIT_TILT_PER_PX = 0.25 * DEG2RAD;
/** The flattest and the steepest view a tilt reaches (rad). */
const TILT_FLATTEST = -1 * DEG2RAD;
const TILT_STEEPEST = -PITCH_LIMIT;
/** m a tilt keeps above the ground. */
const TILT_CLEARANCE = 3;
/** m ahead a turn over the open sky goes round. */
const SKY_PIVOT_M = 300;

const UP = new Vector3(0, 1, 0);
/** The middle of the picture. */
export const CENTRE: Ndc = { x: 0, y: 0 };

/** Zero velocity at both ends. */
const smoothStep = (t: number): number => t * t * (3 - 2 * t);

/**
 * The world ray through a screen point (unit length), from the camera's
 * own pose: its world matrix is a frame old while a frame's gestures land.
 */
export function cameraRay(camera: PerspectiveCamera, at: Ndc): Vector3 {
  const t = Math.tan((camera.fov * DEG2RAD) / 2);
  return new Vector3(at.x * t * camera.aspect, at.y * t, -1)
    .normalize()
    .applyQuaternion(camera.quaternion);
}

type Hold = "look" | "orbit" | "plane" | "slide";

/** What one step did, so letting go can carry it on: angles (yaw and
 *  pitch, or turn and tilt) and metres. */
interface Moved {
  ms: number;
  a: number;
  b: number;
  by: Vector3;
}

export function createCameraGrip(
  camera: PerspectiveCamera,
  opts: CameraGripOptions
): CameraGrip {
  const euler = new Euler(0, 0, 0, "YXZ");
  let held: {
    how: Hold;
    /** what was grabbed */
    point: Vector3;
    /** m the grabbed point lies ahead along the view's axis */
    depth: number;
    last: Ndc;
  } | null = null;
  let trail: Moved[] = [];
  /** What goes on by itself: steps on, and says whether there is more. */
  let running: ((dt: number) => boolean) | null = null;

  const rayThrough = (at: Ndc) => cameraRay(camera, at);

  const axis = (): Vector3 => rayThrough(CENTRE);

  const turnView = (yaw: number, pitch: number) => {
    euler.setFromQuaternion(camera.quaternion);
    euler.y += yaw;
    euler.x = clampPitch(euler.x + pitch);
    euler.z = 0;
    camera.quaternion.setFromEuler(euler);
  };

  /**
   * The camera turned rigidly round `pivot`. A tilt stops at the flattest
   * and the steepest view and before the ground; a roof that lifts the
   * camera on its way tips the view after it, so the pivot stays where it
   * is on the screen.
   */
  const orbit = (pivot: Vector3, turn: number, tilt: number) => {
    euler.setFromQuaternion(camera.quaternion);
    const arm = camera.position.clone().sub(pivot).applyAxisAngle(UP, turn);
    euler.y += turn;
    // a view above the flattest (a low spot, looking up) only comes down
    const by =
      euler.x > TILT_FLATTEST
        ? Math.min(tilt, 0)
        : clamp(euler.x + tilt, TILT_STEEPEST, TILT_FLATTEST) - euler.x;
    const side = new Vector3(Math.cos(euler.y), 0, -Math.sin(euler.y));
    const tipped = arm.clone().applyAxisAngle(side, by);
    const floor = opts.groundAt(pivot.x + tipped.x, pivot.z + tipped.z);
    // (from low over the street a tilt still leads up)
    const clear =
      tipped.y > arm.y || pivot.y + tipped.y > floor + TILT_CLEARANCE;
    if (by !== 0 && clear) {
      arm.copy(tipped);
      euler.x += by;
    }
    camera.position.copy(pivot).add(arm);
    const wanted = camera.position.y;
    opts.keepClear();
    if (camera.position.y !== wanted) {
      const level = Math.max(Math.hypot(arm.x, arm.z), 1);
      euler.x = clampPitch(
        euler.x +
          Math.atan2(pivot.y - camera.position.y, level) -
          Math.atan2(pivot.y - wanted, level)
      );
    }
    euler.z = 0;
    camera.quaternion.setFromEuler(euler);
  };

  const stop = () => {
    running = null;
  };

  /** How a hand at `at` holds the city. */
  const holdOf = (at: Ndc, hit: GripHit | null): Hold => {
    if (!hit) {
      return "look";
    }
    return !hit.building && -rayThrough(at).y > SLIDE_FALL ? "slide" : "plane";
  };

  /** The world point `m` along the ray through `at`. */
  const pointAt = (at: Ndc, m: number): Vector3 =>
    camera.position.clone().addScaledVector(rayThrough(at), m);

  const pivotAt = (at: Ndc): Vector3 => {
    for (const p of [at, CENTRE]) {
      const hit = opts.hitAlong(rayThrough(p));
      if (hit) {
        return pointAt(p, hit.distance);
      }
    }
    return pointAt(CENTRE, SKY_PIVOT_M);
  };

  /** The angle of a screen point off the axis, along x and along y (rad). */
  const angleOf = (at: Ndc): { x: number; y: number } => {
    const t = Math.tan((camera.fov * DEG2RAD) / 2);
    return { x: Math.atan(at.x * t * camera.aspect), y: Math.atan(at.y * t) };
  };

  const look = (step: GripStep, last: Ndc): Omit<Moved, "ms"> => {
    const now = angleOf(step);
    const was = angleOf(last);
    const speed = Math.hypot(step.dx, step.dy) / Math.max(step.ms, 4);
    const ahead =
      1 + SWIPE_GAIN * clamp((speed - SWIPE_FROM) / SWIPE_RANGE, 0, 1);
    const a = (now.x - was.x) * ahead;
    const b = (was.y - now.y) * ahead;
    turnView(a, b);
    return { a, b, by: new Vector3() };
  };

  /** The camera where `point` lies under `at` again. */
  const slideTo = (
    at: Ndc,
    point: Vector3,
    depth: number | null
  ): Omit<Moved, "ms"> => {
    const ray = rayThrough(at);
    const from = camera.position.clone();
    const by = new Vector3();
    if (depth === null) {
      const reach = Math.min(
        (from.y - point.y) / Math.max(-ray.y, SLIDE_MIN_FALL),
        SLIDE_FAR_M
      );
      by.set(point.x - ray.x * reach, from.y, point.z - ray.z * reach);
    } else {
      by.copy(point).addScaledVector(ray, -depth / ray.dot(axis()));
    }
    opts.moveBy(by.sub(from));
    return { a: 0, b: 0, by: camera.position.clone().sub(from) };
  };

  /** One step of a hold, and what it did. */
  const moved = (
    step: GripStep,
    hold: NonNullable<typeof held>
  ): Omit<Moved, "ms"> => {
    if (hold.how === "look") {
      return look(step, hold.last);
    }
    if (hold.how === "orbit") {
      const a = -step.dx * ORBIT_TURN_PER_PX;
      const b = -step.dy * ORBIT_TILT_PER_PX;
      orbit(hold.point, a, b);
      return { a, b, by: new Vector3() };
    }
    return slideTo(step, hold.point, hold.how === "plane" ? hold.depth : null);
  };

  /** Carries the drag's last speed on, fading. */
  const coast = (how: Hold, point: Vector3) => {
    const seconds = trail.reduce((s, m) => s + m.ms, 0) / 1000;
    if (seconds <= 0) {
      return;
    }
    const by = new Vector3();
    let a = 0;
    let b = 0;
    for (const m of trail) {
      a += m.a / seconds;
      b += m.b / seconds;
      by.addScaledVector(m.by, 1 / seconds);
    }
    running = (dt) => {
      const fade = Math.exp(-dt / COAST_TAU);
      const s = COAST_TAU * (1 - fade);
      if (how === "look") {
        turnView(a * s, b * s);
      } else if (how === "orbit") {
        orbit(point, a * s, b * s);
      } else {
        opts.moveBy(by.clone().multiplyScalar(s));
      }
      a *= fade;
      b *= fade;
      by.multiplyScalar(fade);
      return (
        Math.hypot(a, b) * COAST_TAU > COAST_END_RAD ||
        by.length() * COAST_TAU > COAST_END_M
      );
    };
  };

  return {
    grab: (at, hand, lookOnly) => {
      stop();
      trail = [];
      if (hand === "second" && !lookOnly) {
        held = { how: "orbit", point: pivotAt(at), depth: 0, last: at };
        return;
      }
      const ray = rayThrough(at);
      const hit = lookOnly ? null : opts.hitAlong(ray);
      const m = hit?.distance ?? 0;
      held = {
        how: holdOf(at, hit),
        point: pointAt(at, m),
        depth: m * ray.dot(axis()),
        last: at,
      };
    },
    drag: (step) => {
      if (!held) {
        return;
      }
      trail.push({ ms: step.ms, ...moved(step, held) });
      held.last = { x: step.x, y: step.y };
      let kept = trail.reduce((s, m) => s + m.ms, 0);
      while (trail.length > 1 && kept - trail[0].ms >= TRAIL_MS) {
        kept -= trail[0].ms;
        trail.shift();
      }
    },
    carry: (by, zoomed) => {
      if (held) {
        held.point.add(by);
        held.depth -= zoomed.dot(axis());
      }
    },
    loosen: () => {
      trail = [];
      if (held) {
        held.how = "look";
      }
    },
    release: (stillMs) => {
      const hold = held;
      held = null;
      if (hold && stillMs < STILL_MS && !opts.calm()) {
        coast(hold.how, hold.point);
      }
      trail = [];
    },
    turnView,
    pivotAt,
    orbit,
    swing: (pivot, turn, seconds) => {
      if (opts.calm()) {
        stop();
        orbit(pivot, turn, 0);
        return;
      }
      let t = 0;
      running = (dt) => {
        const from = smoothStep(t);
        t = Math.min(t + dt / seconds, 1);
        orbit(pivot, turn * (smoothStep(t) - from), 0);
        return t < 1;
      };
    },
    circle: (pivot, rate) => {
      if (opts.calm()) {
        return;
      }
      running = (dt) => {
        orbit(pivot, rate * dt, 0);
        return true;
      };
    },
    stop,
    step: (dt) => {
      if (running && !running(dt)) {
        running = null;
      }
    },
  };
}
