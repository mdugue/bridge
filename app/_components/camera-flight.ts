import { Matrix4, Quaternion, Vector3 } from "three/webgpu";
import type { PerspectiveCamera } from "three/webgpu";
import { DEG2RAD, directionOf } from "@/lib/city/pose";
import type { Xyz } from "@/lib/city/pose";
import { clamp } from "@/lib/city/math";
import { glideHull, hullLift } from "@/lib/city/clearance";
import type { LiftPoint } from "@/lib/city/clearance";

/** s — minimum flight time so even a tiny hop reads as a deliberate glide. */
const MIN_DURATION = 1.4;
/** s — cap so the longest cross-tile flight never overstays its welcome. */
const MAX_DURATION = 3.8;
/** s per metre of travel, on top of the base — tunes flights to distance. */
const SECONDS_PER_METRE = 0.0012;
const BASE_DURATION = 0.9;
/** s — with reduced motion a flight is a cut: one frame. */
export const CALM_DURATION = 0.001;
/** fraction of the travel distance the path bows upward at its midpoint… */
const ARC_RATIO = 0.12;
/** …clamped here so a long flight doesn't balloon into the stratosphere (m). */
const MAX_ARC = 120;

/** Where a flight should end: a pose expressed like CameraState's angles. */
export interface FlightTarget {
  fov: number;
  /** compass degrees, 0 = north, clockwise (east). */
  headingDeg: number;
  /** + = looking up, − = looking down. */
  pitchDeg: number;
  pos: Xyz;
}

/** How a walk's glide differs from a curated viewpoint's (camera-pose.ts
 *  `flyToViewpoint`). */
export interface GlideOptions {
  /** once there, the camera goes round this world point until any input */
  circle?: Xyz;
  /** a drag on the way looks about and the glide carries on */
  lookAround?: boolean;
  /**
   * The measured ground under the vantage (m, a walk's stop): the eye is
   * taken over it, not over the ground streamed so far, which before the
   * tile lands is the plate's coarse one.
   */
  ground?: number;
  onProgress?: FlightShape["onProgress"];
  pace?: FlightShape["pace"];
}

/** How a flight differs from a scenic glide. */
export interface FlightShape {
  /** m the path bows upward at its middle; default from the distance */
  arc?: number;
  /** s; default from the distance */
  duration?: number;
  /** stretches the duration (a told walk glides slower: 2) */
  pace?: number;
  /**
   * Hears the flight's progress (0…1, before its easing) after each step
   * that moved the camera, and 1 once when it lands, is cancelled or gives
   * way to another flight: what travels with the camera (a walk's hour)
   * stops where the camera stops — an export's held frames, a slow one.
   */
  onProgress?: (t: number) => void;
}

interface ActiveFlight {
  arc: number;
  duration: number;
  elapsed: number;
  endFov: number;
  endPos: Vector3;
  endQuat: Quaternion;
  /** the lift over the straight line that clears what lies beneath it */
  hull: LiftPoint[];
  /** the player took the view: the flight moves the camera, not its aim */
  lookFree: boolean;
  onProgress?: (t: number) => void;
  startFov: number;
  startPos: Vector3;
  startQuat: Quaternion;
}

export interface CameraFlight {
  cancel: () => void;
  isActive: () => boolean;
  /** Where the active flight ends, or null when none is flying. */
  destination: () => Xyz | null;
  /**
   * Hands the view back to the player while the flight carries on moving
   * the camera (a landing that a drag looks around in).
   */
  releaseLook: () => void;
  /**
   * Begins gliding the camera from its current pose to `target`. With
   * `floorAt` — the lowest height the camera may pass at over world (x, z)
   * — the path climbs over whatever stands between the two poses instead
   * of cutting through it. Returns how long it takes (s).
   */
  start: (
    target: FlightTarget,
    floorAt?: (x: number, z: number) => number,
    shape?: FlightShape
  ) => number;
  /**
   * Advances the active flight by `dt` seconds, driving the camera. Returns
   * true while a flight owns the camera (so the caller suspends player input).
   */
  update: (dt: number) => boolean;
}

/** Perlin smootherstep — zero velocity AND acceleration at both ends. */
function smootherStep(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * A self-contained camera tween for the scenic "fly to a viewpoint" buttons.
 * Position eases along a gently bowed arc (so it reads as flight, not a slide)
 * while orientation slerps — quaternions sidestep the heading wrap / gimbal
 * pitfalls of lerping Euler angles. The target orientation is built from the
 * same direction convention (lib/city/pose.ts) applyCameraState uses, so a
 * flight lands on the identical pose a snapshot would restore instantly.
 */
export function createCameraFlight(
  camera: PerspectiveCamera,
  /** the visitor asked for reduced motion: a flight is over at once */
  calm: () => boolean = () => false
): CameraFlight {
  let flight: ActiveFlight | null = null;
  const lookAt = new Vector3();
  const rot = new Matrix4();
  const tmpPos = new Vector3();
  const tmpQuat = new Quaternion();
  // the flight ends: what travels with it lands too
  const land = () => {
    const ended = flight;
    flight = null;
    ended?.onProgress?.(1);
  };

  const targetQuat = (
    endPos: Vector3,
    headingDeg: number,
    pitchDeg: number
  ) => {
    const d = directionOf(headingDeg * DEG2RAD, pitchDeg * DEG2RAD);
    lookAt.set(endPos.x + d.x, endPos.y + d.y, endPos.z + d.z);
    rot.lookAt(endPos, lookAt, camera.up);
    return new Quaternion().setFromRotationMatrix(rot);
  };

  return {
    isActive: () => flight !== null,
    destination: () =>
      flight
        ? { x: flight.endPos.x, y: flight.endPos.y, z: flight.endPos.z }
        : null,
    cancel: () => {
      land();
    },
    releaseLook: () => {
      if (flight) {
        flight.lookFree = true;
      }
    },
    start: (target, floorAt, shape = {}) => {
      land();
      const startPos = camera.position.clone();
      const endPos = new Vector3(target.pos.x, target.pos.y, target.pos.z);
      const dist = startPos.distanceTo(endPos);
      flight = {
        startPos,
        endPos,
        hull: floorAt ? glideHull({ from: startPos, to: endPos }, floorAt) : [],
        startQuat: camera.quaternion.clone(),
        endQuat: targetQuat(endPos, target.headingDeg, target.pitchDeg),
        startFov: camera.fov,
        endFov: target.fov,
        arc: shape.arc ?? Math.min(dist * ARC_RATIO, MAX_ARC),
        duration: calm()
          ? CALM_DURATION
          : (shape.duration ??
              clamp(
                BASE_DURATION + dist * SECONDS_PER_METRE,
                MIN_DURATION,
                MAX_DURATION
              )) * (shape.pace ?? 1),
        elapsed: 0,
        lookFree: false,
        onProgress: shape.onProgress,
      };
      return flight.duration;
    },
    update: (dt) => {
      if (!flight) {
        return false;
      }
      flight.elapsed += dt;
      const t = Math.min(flight.elapsed / flight.duration, 1);
      const e = smootherStep(t);
      tmpPos.lerpVectors(flight.startPos, flight.endPos, e);
      // Bow the path upward, peaking at the midpoint, so the camera lifts and
      // settles rather than sliding through whatever sits between the two
      // poses — and at least as high as the hull that clears the roofs and
      // hills on the way.
      tmpPos.y += Math.max(
        flight.arc * Math.sin(Math.PI * e),
        hullLift(flight.hull, e)
      );
      camera.position.copy(tmpPos);
      if (!flight.lookFree) {
        tmpQuat.slerpQuaternions(flight.startQuat, flight.endQuat, e);
        camera.quaternion.copy(tmpQuat);
      }
      if (flight.startFov !== flight.endFov) {
        camera.fov = flight.startFov + (flight.endFov - flight.startFov) * e;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld(true);
      if (t >= 1) {
        land();
      } else {
        flight.onProgress?.(t);
      }
      return true;
    },
  };
}
