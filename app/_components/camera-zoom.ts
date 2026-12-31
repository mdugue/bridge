/**
 * The wheel, the pinch and the + and − (ADR 0071), one of camera-pose.ts's
 * parts: a way towards what is under the pointer, or back from it, in
 * shares of what is left, so near and far feel the same. It ends in a
 * change of ground: zoomed in all the way over the street, or up to a
 * facade, a further push lands; zoomed out on foot, a further push takes
 * off. The push is a small resistance the HUD can show (`onThreshold`).
 */
import { Vector3 } from "three/webgpu";
import type { PerspectiveCamera } from "three/webgpu";
import { clamp } from "@/lib/city/math";
import { cameraRay, CENTRE } from "./camera-grip";
import type { GripHit, Ndc } from "./camera-grip";
import type { FpsMovement } from "./fps-movement";

/** What a further push does, and how far it is pressed (0…1). */
export interface ZoomThreshold {
  way: "land" | "lift";
  share: number;
}

export interface CameraZoomOptions {
  movement: FpsMovement;
  /** the first thing along a world ray from the camera; null: the sky.
   *  `readyOnly`: a building tile not indexed yet is passed over */
  hitAlong: (direction: Vector3, readyOnly: boolean) => GripHit | null;
  /** ground elevation (world Y) under world (x, z) */
  groundAt: (x: number, z: number) => number;
  /** lands: before `front` where a facade was pushed onto, at `near` where
   *  the ground was close, else below */
  onLand: (at: { point: Vector3; front: boolean } | null) => void;
  onLift: () => void;
  /** the push has begun, went on, or was let go (null) */
  onThreshold?: (at: ZoomThreshold | null) => void;
}

export interface CameraZoom {
  /** Moves by `amount` units of ln(zoom ratio) towards `at` (the centre
   *  without it), or straight down and up (null). */
  by: (amount: number, at?: Ndc | null) => void;
  /** The push so far is dropped (another gesture took over). */
  reset: () => void;
  /** Lets a push that stopped spring back. */
  step: (dt: number) => void;
}

/** m a walker comes nearer per unit: a pinch to twice the distance walks
 *  about ten. */
const WALK_M = 14;
/** On foot a zoom stops this share of the way to what it meets. */
const WALK_SHARE = 0.8;
/** A unit in the air covers 1 − e^−1.7 of what is left (82 %). */
const FLY_RATE = 1.7;
/** m of way taken for the open sky, and the shortest one left (m). */
const SKY_M = 250;
const NEAR_M = 4;
/** The longest a single event moves, forward and back (m). */
const FORWARD_MAX_M = 400;
const BACK_MAX_M = 220;

/** m above the ground zooming in stops at, and lands from. */
const LOW_M = 9;
/** …with this much play (m). */
const LOW_PLAY_M = 0.5;
/** m before a facade zooming in stops at, and lands from. */
const FRONT_M = 30;
/** What was pointed at further away than this is not landed at. */
const LAND_NEAR_M = 90;

/** The push that lands or takes off (units of ln(zoom ratio)): about four
 *  notches of a mouse wheel. */
const PUSH_UNITS = 0.45;
/** s after which a push that stopped is forgotten. */
const PUSH_REST_S = 1.4;

/** A ray this near straight up or down (squared level part) has no way. */
const LEVEL_MIN_SQ = 1e-4;

export function createCameraZoom(
  camera: PerspectiveCamera,
  opts: CameraZoomOptions
): CameraZoom {
  const { movement } = opts;
  const pending = new Vector3();
  let pushed = 0;
  let rested = 0;

  const reset = () => {
    if (pushed !== 0) {
      pushed = 0;
      opts.onThreshold?.(null);
    }
  };

  /** Presses on; true once it gives way. */
  const push = (units: number, way: ZoomThreshold["way"]): boolean => {
    pushed += Math.abs(units);
    rested = 0;
    if (pushed < PUSH_UNITS) {
      opts.onThreshold?.({ way, share: pushed / PUSH_UNITS });
      return false;
    }
    reset();
    return true;
  };

  /** m of an earlier step still to travel along `line`: they count as gone. */
  const goneAlong = (line: Vector3): number => {
    movement.pendingDolly(pending);
    const per = line.lengthSq();
    return per < LEVEL_MIN_SQ ? 0 : pending.dot(line) / per;
  };

  /** On foot: along the ground that way, and off it when zooming out. */
  const walk = (units: number, towards: Vector3) => {
    if (units < 0) {
      if (push(units, "lift")) {
        opts.onLift();
      }
      return;
    }
    reset();
    const hit = opts.hitAlong(towards, false);
    let metres = units * WALK_M;
    if (hit) {
      // the move is the ray's level part (fps-movement.ts)
      const line = new Vector3(towards.x, 0, towards.z);
      const left = Math.max(hit.distance - goneAlong(line), 0);
      metres = Math.min(metres, left * WALK_SHARE);
    }
    movement.dolly(metres, towards);
  };

  /** Whether zooming in is at its end: low over the ground, or before a
   *  facade. */
  const atTheEnd = (hit: GripHit | null): hit is GripHit => {
    if (!hit) {
      return false;
    }
    const p = camera.position;
    movement.pendingDolly(pending);
    const above = p.y + pending.y - opts.groundAt(p.x, p.z);
    return (
      above < LOW_M + LOW_PLAY_M || (hit.building && hit.distance < FRONT_M)
    );
  };

  const fly = (units: number, towards: Vector3) => {
    const p = camera.position;
    // (on the way back it only sets the pace, which is worth no stall)
    const hit = opts.hitAlong(towards, units < 0);
    if (units > 0 && atTheEnd(hit)) {
      if (push(units, "land")) {
        opts.onLand(
          hit.distance < LAND_NEAR_M
            ? {
                point: p.clone().addScaledVector(towards, hit.distance),
                front: hit.building,
              }
            : null
        );
      }
      return;
    }
    reset();
    if (!hit) {
      // nothing to come nearer to (the sky): level, never up into it
      towards.y = 0;
      if (towards.lengthSq() < LEVEL_MIN_SQ) {
        camera.getWorldDirection(towards).setY(0);
      }
      towards.normalize();
    }
    const left = hit
      ? Math.max(hit.distance - goneAlong(towards), NEAR_M)
      : SKY_M;
    let metres = clamp(
      left * (1 - Math.exp(-units * FLY_RATE)),
      -BACK_MAX_M,
      FORWARD_MAX_M
    );
    if (metres > 0 && towards.y < 0) {
      movement.pendingDolly(pending);
      const room = p.y + pending.y - opts.groundAt(p.x, p.z) - LOW_M;
      metres = Math.min(metres, Math.max(room, 0) / -towards.y);
    }
    movement.dolly(metres, towards);
  };

  return {
    by: (amount, at = CENTRE) => {
      const towards = at ? cameraRay(camera, at) : new Vector3(0, -1, 0);
      if (movement.getMode() === "walk") {
        walk(amount, towards);
      } else {
        fly(amount, towards);
      }
    },
    reset,
    step: (dt) => {
      rested += dt;
      if (pushed !== 0 && rested > PUSH_REST_S) {
        reset();
      }
    },
  };
}
