import type { PerspectiveCamera } from "three/webgpu";
import { Vector3 } from "three/webgpu";
import { approachHeight } from "@/lib/city/ground-clamp";
import { clamp } from "@/lib/city/math";
import type { MovementMode } from "@/lib/city/site";

export type { MovementMode } from "@/lib/city/site";

/** m/s. Walk is pedestrian-ish (Shift sprints). */
const WALK_SPEED = 9;
const SPRINT_FACTOR = 3;
/** Shift in the air: faster, within the same map's pace. */
const FLY_FAST_FACTOR = 2.2;
/**
 * Flying scales with the height above the ground, like a map's pan speed
 * with its zoom: skimming the street at 15 m/s, 35 m/s at rooftop height,
 * up to 180 m/s high over the city — one speed was either a crawl from
 * 300 m up or a blur at 5 m.
 */
const FLY_SPEED = 35;
const FLY_SPEED_MIN = 15;
const FLY_SPEED_MAX = 180;
/** m/s gained per metre above the ground… */
const FLY_SPEED_PER_M = 0.8;
/** …on top of this base (so 35 m/s at about 30 m up). */
const FLY_SPEED_BASE = 10;
/**
 * s — a dolly (pinch, wheel) eases out over about this long instead of
 * jumping: a wheel notch reads as a short push, and the rest of a pinch
 * coasts on a little after the fingers lift.
 */
const DOLLY_TAU = 0.15;
/** m of dolly left over that is no longer worth a frame. */
const DOLLY_EPSILON = 0.01;
/** A dolly's line shorter than this (squared) leads nowhere. */
const MIN_DOLLY_LINE_SQ = 1e-12;
/** Eased input left over (squared) that no longer moves. */
const INPUT_END_SQ = 1e-4;
/** seconds — eye-height smoothing over the ~4 m DGM grid */
const GROUND_TAU = 0.12;

/** The key codes movement reads — pressing one is the player taking the wheel. */
export const MOVEMENT_KEYS: ReadonlySet<string> = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "KeyE",
  "KeyQ",
  "KeyC",
  "ShiftLeft",
  "ShiftRight",
]);

export interface FpsMovementOptions {
  eyeHeight: number;
  /** ground elevation (world Y) at world (x, z); null = off the terrain */
  groundHeight: (x: number, z: number) => number | null;
  /**
   * Optional wall collision (walking and flying): receives the current
   * position and the proposed horizontal step, returns the step to actually
   * apply.
   */
  resolveStep?: (position: Vector3, displacement: Vector3) => Vector3;
  /** s — keys and stick ease in and out with this time constant; 0: at
   *  once */
  ease?: number;
}

export interface FpsMovement {
  getMode: () => MovementMode;
  /** The view's turn from the keys: +1 turns right, −1 left. The arrows,
   *  and on foot Q and E. */
  turnInput: () => number;
  /** Q and E in the air: +1 circles to the right (E), −1 to the left. */
  circleInput: () => number;
  press: (code: string) => void;
  release: (code: string) => void;
  /** Drops every held key and the stick — call when the window loses focus. */
  releaseAll: () => void;
  /**
   * Analog move input from the virtual joystick: x = strafe right,
   * y = forward, both in [-1, 1]; `fast`: pushed beyond its rim, it runs.
   * Adds to whatever keys contribute.
   */
  setAnalog: (x: number, y: number, fast?: boolean) => void;
  /** Analog climb input from the height slider (fly mode), in [-1, 1]:
   *  + climbs. Adds to Space and C. */
  setClimb: (v: number) => void;
  setMode: (mode: MovementMode) => void;
  /**
   * Pushes the camera `metres` forward (< 0: back), eased over a few frames:
   * on foot along the ground, walls stopping it; in the air along the line,
   * down too, never through the ground. Adds up. `towards` (a world
   * direction, unit length) is the line — the ray under the pointer or
   * between the fingers; without it the view as it is now. On foot only
   * its level part counts, as long as it is: a ray steeply down walks
   * little, one past the feet a little back, never a sudden full step.
   */
  dolly: (metres: number, towards?: Vector3) => void;
  /** The dolly still to travel (world m), written into `out`. */
  pendingDolly: (out: Vector3) => Vector3;
  /** Drops whatever still runs out: a pending dolly, the ease of a key let
   *  go (a glide takes the camera). A key still held goes on. */
  rest: () => void;
  /** a dolly is still travelling, or a key or the stick moves the camera */
  moving: () => boolean;
  /** Snaps the eye onto the ground at the current spot (used by teleports). */
  snapToGround: () => void;
  update: (dt: number) => void;
}

/**
 * WASD movement with two modes:
 *  - walk: eye glued to terrain + eyeHeight (smoothed); Shift sprints.
 *  - fly: free movement, Space climbs and C sinks (or the height
 *    slider), Shift is faster;
 *    sinking stops at eye height above the ground, and facades stop it
 *    like a walker.
 * Horizontal motion always follows the camera heading projected onto the
 * ground plane.
 */
export function createFpsMovement(
  camera: PerspectiveCamera,
  options: FpsMovementOptions
): FpsMovement {
  const keys = new Set<string>();
  const forward = new Vector3();
  const right = new Vector3();
  const displacement = new Vector3();
  let mode: MovementMode = "walk";
  let analogX = 0;
  let analogY = 0;
  let analogFast = false;
  let analogClimb = 0;
  /** the eased input: strafe, forward, climb */
  const eased = new Vector3();
  /** the dolly still to travel (world m) */
  const pendingDolly = new Vector3();
  const dollyTake = new Vector3();
  const look = new Vector3();

  const fast = () =>
    analogFast || keys.has("ShiftLeft") || keys.has("ShiftRight");

  /** What the keys, the stick and the slider ask for: strafe, forward,
   *  climb. */
  const wanted = (): [number, number, number] => {
    let ix = analogX;
    let iy = analogY;
    // The arrows as in Street View: up and down walk, left and right turn
    // (turnInput).
    if (keys.has("KeyW") || keys.has("ArrowUp")) {
      iy += 1;
    }
    if (keys.has("KeyS") || keys.has("ArrowDown")) {
      iy -= 1;
    }
    if (keys.has("KeyD")) {
      ix += 1;
    }
    if (keys.has("KeyA")) {
      ix -= 1;
    }
    // Diagonals and stacked stick+key input move at walking speed, not √2x
    // or 2x — this also keeps the collision ray budget honest (the budget is
    // derived from the step length).
    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    const climb =
      analogClimb + (keys.has("Space") ? 1 : 0) - (keys.has("KeyC") ? 1 : 0);
    return [ix, iy, mode === "fly" ? clamp(climb, -1, 1) : 0];
  };

  /** Eases the input towards what is asked for. */
  const easeInput = (dt: number) => {
    const [x, y, v] = wanted();
    const tau = options.ease ?? 0;
    const t = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
    eased.set(
      eased.x + (x - eased.x) * t,
      eased.y + (y - eased.y) * t,
      eased.z + (v - eased.z) * t
    );
    // let go: over once it is no longer worth a frame
    if (x === 0 && y === 0 && v === 0 && eased.lengthSq() < INPUT_END_SQ) {
      eased.set(0, 0, 0);
    }
  };

  /** Proposed horizontal step at the eased input, never longer than `step`. */
  const horizontalStep = (step: number): Vector3 => {
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, camera.up).normalize();
    displacement.set(0, 0, 0);
    displacement.addScaledVector(forward, step * eased.y);
    displacement.addScaledVector(right, step * eased.x);
    return displacement;
  };

  /** Q (−1) and E (+1). */
  const sideKeys = () =>
    (keys.has("KeyE") ? 1 : 0) - (keys.has("KeyQ") ? 1 : 0);

  const clampToGround = (dt: number) => {
    const ground = options.groundHeight(camera.position.x, camera.position.z);
    if (ground === null) {
      return; // off the DGM: hold the current height
    }
    camera.position.y = approachHeight(
      camera.position.y,
      ground + options.eyeHeight,
      dt,
      GROUND_TAU
    );
  };

  /** Sinks by `dy` (< 0), but never through the ground. */
  const sink = (dy: number) => {
    const ground = options.groundHeight(camera.position.x, camera.position.z);
    const floor =
      ground === null ? Number.NEGATIVE_INFINITY : ground + options.eyeHeight;
    // Already below the floor (a pose set from outside): hold, never yank.
    camera.position.y = Math.max(
      camera.position.y + dy,
      Math.min(floor, camera.position.y)
    );
  };

  /** The horizontal step, slid along (or stopped by) a facade it meets. */
  const collide = (proposed: Vector3): Vector3 =>
    options.resolveStep
      ? options.resolveStep(camera.position, proposed)
      : proposed;

  /** This frame's share of the pending dolly (world m). */
  const dollyStep = (dt: number): Vector3 => {
    dollyTake.copy(pendingDolly).multiplyScalar(1 - Math.exp(-dt / DOLLY_TAU));
    if (pendingDolly.distanceTo(dollyTake) < DOLLY_EPSILON) {
      dollyTake.copy(pendingDolly);
    }
    pendingDolly.sub(dollyTake);
    return dollyTake;
  };

  /** Fly speed (m/s) at the camera's height above the ground. */
  const flySpeed = (): number => {
    const ground = options.groundHeight(camera.position.x, camera.position.z);
    if (ground === null) {
      return FLY_SPEED;
    }
    const above = Math.max(camera.position.y - ground, 0);
    return Math.min(
      Math.max(FLY_SPEED_BASE + above * FLY_SPEED_PER_M, FLY_SPEED_MIN),
      FLY_SPEED_MAX
    );
  };

  const update = (dt: number) => {
    const dolly = dollyStep(dt);
    easeInput(dt);
    if (mode === "walk") {
      const step = WALK_SPEED * (fast() ? SPRINT_FACTOR : 1) * dt;
      // horizontalStep leaves the level heading in `forward`.
      const proposed = horizontalStep(step);
      proposed.x += dolly.x;
      proposed.z += dolly.z;
      camera.position.add(collide(proposed));
      clampToGround(dt);
      return;
    }
    // Flying meets the facades too: a flight never passes into a building
    // (over its roof it has nothing to meet). The roofs themselves are
    // camera-pose.ts's clearance guard. A dolly runs along its line, so
    // pinching over the street below sinks towards it.
    const step = flySpeed() * (fast() ? FLY_FAST_FACTOR : 1) * dt;
    const proposed = horizontalStep(step);
    proposed.x += dolly.x;
    proposed.z += dolly.z;
    camera.position.add(collide(proposed));
    const climb = eased.z * step + dolly.y;
    if (climb > 0) {
      camera.position.y += climb;
    } else if (climb < 0) {
      sink(climb);
    }
  };

  return {
    update,
    turnInput: () => {
      const arrows =
        (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
      return mode === "walk" ? clamp(arrows + sideKeys(), -1, 1) : arrows;
    },
    circleInput: () => (mode === "fly" ? sideKeys() : 0),
    press: (code) => {
      if (MOVEMENT_KEYS.has(code)) {
        keys.add(code);
      }
    },
    release: (code) => {
      keys.delete(code);
    },
    releaseAll: () => {
      keys.clear();
      analogX = 0;
      analogY = 0;
      analogFast = false;
      analogClimb = 0;
      eased.set(0, 0, 0);
      pendingDolly.set(0, 0, 0);
    },
    dolly: (metres, towards) => {
      if (!Number.isFinite(metres) || metres === 0) {
        return;
      }
      if (towards) {
        look.copy(towards);
      } else {
        camera.getWorldDirection(look);
      }
      if (mode === "walk") {
        // The level part at its own length: shorter the steeper the ray,
        // so the walk fades out towards the feet rather than flipping.
        look.y = 0;
      } else {
        look.normalize();
      }
      if (look.lengthSq() < MIN_DOLLY_LINE_SQ) {
        return;
      }
      pendingDolly.addScaledVector(look, metres);
    },
    pendingDolly: (out) => out.copy(pendingDolly),
    moving: () => eased.lengthSq() > 0 || pendingDolly.lengthSq() > 0,
    rest: () => {
      pendingDolly.set(0, 0, 0);
      eased.set(0, 0, 0);
    },
    setAnalog: (x, y, fastNow = false) => {
      analogX = clamp(x, -1, 1);
      analogY = clamp(y, -1, 1);
      analogFast = fastNow;
    },
    setClimb: (v) => {
      analogClimb = clamp(v, -1, 1);
    },
    getMode: () => mode,
    setMode: (next) => {
      mode = next;
      // A push meant for one mode is not carried into the other.
      pendingDolly.set(0, 0, 0);
      eased.z = 0;
    },
    snapToGround: () => {
      const ground = options.groundHeight(camera.position.x, camera.position.z);
      if (ground !== null) {
        camera.position.y = ground + options.eyeHeight;
      }
    },
  };
}
