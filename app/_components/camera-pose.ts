import { Euler, Vector3 } from "three/webgpu";
import type { PerspectiveCamera } from "three/webgpu";
import { epsgToWorld, worldToEpsg } from "@/lib/city/ground-clamp";
import type { RecenterOffset } from "@/lib/city/ground-clamp";
import {
  clampPitch,
  DEG2RAD,
  directionOf,
  EYE_HEIGHT,
  headingPitchOf,
  nextFov,
  RAD2DEG,
} from "@/lib/city/pose";
import type { CameraState, PlayerPose, Xyz } from "@/lib/city/pose";
import { easeAngleDeg } from "@/lib/city/geolocation";
import { groundRayDistance } from "@/lib/city/ground-ray";
import {
  clearHeight,
  GROUND_CLEARANCE,
  nearestFree,
  ROOF_CLEARANCE,
} from "@/lib/city/clearance";
import { openHeading, placeBefore } from "@/lib/city/landing";
import type { LandingFront, LandingProbe } from "@/lib/city/landing";
import { createCameraFlight } from "./camera-flight";
import type { FlightTarget, GlideOptions } from "./camera-flight";
import { createCameraGrip } from "./camera-grip";
import type { GripHit, GripStep, Ndc } from "./camera-grip";
import { createCameraZoom } from "./camera-zoom";
import type { ZoomThreshold } from "./camera-zoom";
import { createFpsMovement, MOVEMENT_KEYS } from "./fps-movement";
import type { FpsMovementOptions, MovementMode } from "./fps-movement";
import type { ViewpointGeometry } from "@/lib/city/site";

/**
 * Time constant of the follow ease (s): long enough to swallow a phone
 * compass's jitter, short enough that the view still feels attached.
 */
const FOLLOW_TAU = 0.12;
/**
 * The position's ease (s): GPS fixes arrive about once a second and scatter
 * by metres, so the camera glides between them rather than hopping.
 */
const FOLLOW_POSITION_TAU = 1;
/** A fix further than this (m) is a jump, not a step: land at once. */
const FOLLOW_SNAP_M = 40;

/** A view direction in compass degrees on the scene's grid. */
export interface FollowAim {
  headingDeg: number;
  pitchDeg: number;
}

/**
 * m above the ground where a walker's knees are: a shed lower than the eye
 * still counts as standing in it.
 */
const KNEE_HEIGHT = 0.5;

/** The buildings, as the clearance guard asks after them (collision.ts). */
export interface CameraSolids {
  /** inside a building at world (x, y, z): the roof's height above, else null */
  roofAbove: (x: number, y: number, z: number) => number | null;
  /** the highest building surface over world (x, z), or null */
  topAt: (x: number, z: number) => number | null;
  /** distance along a world ray to the first building, or null within `far`;
   *  `readyOnly`: a building tile not indexed yet is passed over, not
   *  indexed now (a drag must not stall on it) */
  along?: (
    origin: Vector3,
    direction: Vector3,
    far: number,
    readyOnly?: boolean
  ) => number | null;
}

/** rad/s an arrow key turns the view (a full turn in about five seconds). */
const KEY_TURN_RADIANS_PER_S = 1.25;
/** rad per CSS px of pointer-locked mouse motion. */
const MOUSE_RADIANS_PER_PX = 0.002;
/** rad/s Q and E circle by in the air, and a card's *Umrunden*. */
const KEY_CIRCLE_RADIANS_PER_S = 1.1;
const CIRCLE_RADIANS_PER_S = 0.22;
/** rad two fingers turn before a turn is meant, and ends live mode: a pinch
 *  never keeps its angle quite. */
const LIVE_TURN = 15 * DEG2RAD;
/** s — keys and stick ease in and out with this time constant. */
const INPUT_TAU = 0.11;
/** s the view takes to turn north. */
const NORTH_S = 0.7;
/** The views *Zurück* remembers. */
const VIEWS_MAX = 12;

/** m above the ground a take-off (walk → fly) rises to, m over a roof it
 *  rises to at least… */
const TAKEOFF_HEIGHT = 30;
const TAKEOFF_OVER_ROOF = 8;
/** …and m it backs off, so the spot one stood on stays in the picture. */
const TAKEOFF_BACK = 27;
/** s the take-off takes. */
const TAKEOFF_DURATION = 1.1;
/** deg — taking off, the view tips down onto the street. */
const TAKEOFF_PITCH_DEG = -24;
/** deg — landed before a front, the view lifts a little up it. */
const FRONT_PITCH_DEG = 8;
/** The view's pitch before a building of a known height: up to its middle,
 *  not into the sky (deg). */
const FRONT_PITCH_MAX_DEG = 24;
/** deg of street below its foot that stay in the picture. */
const FRONT_STREET_DEG = 2;
/** s — a landing (fly → walk): this, plus LANDING_S_PER_SQRT_M · √drop… */
const LANDING_BASE = 0.35;
const LANDING_S_PER_SQRT_M = 0.12;
/** …at most (s): even from 1 km up the landing is a breath, not a wait. */
const LANDING_MAX = 2.2;

/** A double-tap glide: s, plus TRAVEL_S_PER_M per metre… */
const TRAVEL_BASE = 0.6;
const TRAVEL_S_PER_M = 0.004;
const TRAVEL_MIN = 0.8;
const TRAVEL_MAX = 2.6;
/** How long the glide over `metres` takes (s). */
const travelSeconds = (metres: number) =>
  Math.min(
    Math.max(TRAVEL_BASE + metres * TRAVEL_S_PER_M, TRAVEL_MIN),
    TRAVEL_MAX
  );
/** …bowing up by this share of the distance on foot (a hop, not a flight). */
const TRAVEL_ARC_RATIO = 0.06;
const TRAVEL_MAX_ARC = 25;
/**
 * In the air a double tap flies this share of the way towards the tapped
 * spot, along the line of sight — the spot stays where it was on screen,
 * only nearer, like a map's double-tap zoom.
 */
const FLY_TRAVEL_SHARE = 0.6;

export interface CameraPoseOptions {
  /**
   * The lowest real terrain elevation (world Y) so far: where the player
   * stands when a spot lies off every tile's DGM. A getter because it drops
   * as more tiles land.
   */
  groundFloor: () => number;
  /** ground elevation (world Y) at EPSG (x, y); null = off every tile */
  heightAt: (epsgX: number, epsgY: number) => number | null;
  /**
   * A coarser ground where `heightAt` has none yet (the site's plate):
   * what a vantage's height above the ground is taken over before its
   * tile has landed, so a glide to a hill ends over the hill.
   */
  coarseHeightAt?: (epsgX: number, epsgY: number) => number | null;
  offset: RecenterOffset;
  /**
   * Live mode ended because the player took over by hand — looked around,
   * or walked with the keys or the stick — and the HUD un-presses its
   * toggle. Not called when the HUD itself switches it off.
   */
  onFollowEnd?: () => void;
  onModeChange?: (mode: MovementMode) => void;
  /** a further push of the zoom will land or take off (camera-zoom.ts) */
  onThreshold?: (at: ZoomThreshold | null) => void;
  /** whether there is a view to go back to (`back`) */
  onBack?: (available: boolean) => void;
  /** the visitor asked for reduced motion: glides jump, nothing coasts */
  calm?: () => boolean;
  /**
   * A pose set from outside (spawn, teleport, snapshot): reported at once so
   * the minimap doesn't lag a tick behind. The render loop samples getPose
   * for the continuous updates.
   */
  onPose?: (pose: PlayerPose) => void;
  /** wall collision for walking and flying (collision.ts) */
  resolveStep?: FpsMovementOptions["resolveStep"];
  /**
   * The buildings the camera must never end up inside; without them only
   * the ground bounds it.
   */
  solids?: CameraSolids;
}

/** m — how far a dolly's ray looks for something to head for. */
const DOLLY_RAY_FAR = 6000;
/** The view's centre in NDC. */
const CENTRE: Ndc = { x: 0, y: 0 };

export interface CameraPose {
  /** Restores a camera pose captured by getCameraState (snapshot replay). */
  applyCameraState: (state: CameraState) => void;
  /** Back to the view before the last jump (a place, a double click, a
   *  card's view), if there is one. */
  back: () => void;
  /** A hand came down on the canvas: whatever goes on by itself stops. */
  halt: () => void;
  /**
   * A hand takes hold of the city at a screen point (camera-grip.ts): the
   * first moves it, the second turns it round the point; on foot, and
   * while the player's own landing carries the camera, it looks about.
   */
  grab: (at: Ndc, hand: "first" | "second") => void;
  drag: (step: GripStep) => void;
  /** The hand lets go `stillMs` after it last moved. */
  letGo: (stillMs: number) => void;
  /** Two fingers came down round a screen point. */
  beginPair: (at: Ndc) => void;
  /** The pair spread by `units` of ln(distance ratio) about its middle. */
  pinch: (units: number, at: Ndc) => void;
  /** The pair turns (rad, + to the left) and tilts (rad, + up) the view
   *  round what it holds; nothing on foot. */
  orbitPair: (turn: number, tilt: number) => void;
  /** Turns the view north: on foot on the spot, in the air round what the
   *  middle of the picture looks at. */
  north: () => void;
  /** Something moves the camera: a glide, a drag coasting out, a key. */
  moving: () => boolean;
  /** Drops a scenic glide in progress — the player took the wheel. */
  cancelGlide: () => void;
  /**
   * The wheel, + and −: `amount` units of ln(zoom ratio) nearer (> 0) to
   * the screen point `at` (the pointer; the centre without it) or back
   * from it, as maps zoom about the cursor (camera-zoom.ts). In the air in
   * shares of the way that is left; low over the street or before a facade
   * a further push lands, on foot one back takes off.
   */
  dolly: (amount: number, at?: Ndc) => void;
  /**
   * Teleports the camera (world/Y-up coords) — used by tests and QA.
   * Switches to fly mode so the ground clamp doesn't drag the camera down.
   */
  flyTo: (position: Xyz, lookAt: Xyz) => void;
  /**
   * Smoothly glides the camera to a curated scenic Viewpoint (animated, unlike
   * the instant applyCameraState), landing in the viewpoint's movement mode;
   * `pace` stretches the glide and `onProgress` hears it (camera-flight.ts).
   * With `lookAround` a drag on the way looks about and the glide carries
   * on (a walk's long glide), as in a landing; without, it stops the
   * glide. With `circle` the camera goes round that world point once there,
   * until any input. Returns how long the glide takes (s).
   */
  flyToViewpoint: (
    viewpoint: ViewpointGeometry,
    glide?: GlideOptions
  ) => number;
  /**
   * The pose as a vantage the glide can fly back to. Height is captured
   * ABOVE THE TERRAIN, like the curated viewpoints, so the saved view still
   * lands correctly once a finer tile refines the ground under it.
   */
  captureViewpoint: () => ViewpointGeometry;
  /** Captures the full camera pose for a reproducible snapshot. */
  getCameraState: () => CameraState;
  /** Where the glide in progress lands (EPSG), or null when none is. */
  getGlideTarget: () => { epsgX: number; epsgY: number } | null;
  /**
   * Glides to EPSG coordinates (the minimap): on foot to stand there,
   * looking ahead; in the air at the same height above the ground, the aim
   * held. A trip across the city bows up and over the roofs on its way.
   */
  glideToSpot: (epsgX: number, epsgY: number) => void;
  getMode: () => MovementMode;
  getPose: () => PlayerPose;
  /**
   * Puts the camera on a viewpoint at once, no glide — the spawn. Lands in
   * the viewpoint's movement mode.
   */
  placeAt: (viewpoint: ViewpointGeometry) => void;
  /** Mouse-look (pointer lock): motion in CSS px, the view follows it. */
  look: (dxPx: number, dyPx: number) => void;
  /** A movement key went down (other codes are ignored). */
  press: (code: string) => void;
  release: (code: string) => void;
  /** Drops every held key and the stick — the window lost focus. */
  releaseAll: () => void;
  /** analog joystick input: x = strafe right, y = forward, both [-1, 1];
   *  `fast`: pushed beyond its rim, it runs */
  setMoveInput: (x: number, y: number, fast?: boolean) => void;
  /** analog height-slider input (in the air), [-1, 1]: + climbs */
  setClimbInput: (v: number) => void;
  setMovementMode: (mode: MovementMode) => void;
  /**
   * Live mode, the view half: the aim (grid heading + pitch, degrees) the
   * view eases towards every step, or null to stop. A glide suspends it;
   * a manual look or move ends live mode (onFollowEnd) — climbing, sinking
   * and switching to fly mode do not.
   */
  setFollowAim: (aim: FollowAim | null) => void;
  /**
   * Live mode, the position half: the EPSG ground point (a GPS fix) the
   * camera eases towards, or null to stop. A jump further than
   * FOLLOW_SNAP_M (the first fix, a fix after a tunnel) lands at once.
   * Only x/z follow: on foot the ground clamp sets the height, in the air
   * the camera keeps its altitude.
   */
  setFollowPosition: (epsg: { x: number; y: number } | null) => void;
  /** Advances the glide or the player's movement by `dt` seconds. */
  step: (dt: number) => void;
  /** Drops the player at EPSG coordinates, standing on the terrain. */
  teleportTo: (epsgX: number, epsgY: number) => void;
  toggleMode: () => void;
  /**
   * Double tap: glides to a world point — on foot to stand there, in the
   * air part of the way along the line of sight.
   */
  travelTo: (point: Xyz) => void;
  /** On foot before a building, its front in view (the card's
   *  *Davorstellen*); from the air it lands there. `aim` turns the view
   *  it ends in (clear of the card). */
  standBefore: (
    front: LandingFront,
    aim?: (view: FlightTarget) => Pick<FlightTarget, "headingDeg" | "pitchDeg">
  ) => void;
  /** Where on the ground the player's own journey ends; null without one. */
  goal: () => Xyz | null;
  /** Wheel zoom (FOV): `ratio` > 1 zooms in, relative to the current FOV. */
  zoomBy: (ratio: number) => void;
}

/**
 * Owns the camera's pose: where the player stands, which way they look, walk
 * vs fly, and the scenic glides. Every way the pose can change goes through
 * here, which is what makes the one rule enforceable: **any player input
 * takes the wheel** — a movement key, the stick, a drag, a pinch or a mode
 * switch cancels a scenic glide instead of fighting it or being swallowed by
 * it. Poses set from outside (spawn, teleport, snapshot) do the same. The
 * player's own landing, take-off or trip on foot is the exception for a
 * drag: it looks around while the glide carries on, so a walker is never
 * left hanging in mid-air.
 *
 * The other rule: **the camera is never below the ground or inside a
 * building** — not after a step, a glide frame (the glide plans its path
 * over what lies between), a teleport, a snapshot, a GPS fix, nor when a
 * tile lands around it. A walker is set out beside the building, anything
 * in the air lifted over its roof (lib/city/clearance.ts).
 *
 * Movement physics is fps-movement.ts, the tween camera-flight.ts, what a
 * hand does camera-grip.ts and the zoom camera-zoom.ts; the DOM adapters (keyboard-controls.ts, touch-controls.ts) translate events
 * into these calls.
 */
export function createCameraPose(
  camera: PerspectiveCamera,
  opts: CameraPoseOptions
): CameraPose {
  const { offset } = opts;
  /** ground elevation at world (x, z); null off every tile */
  const terrainWorld = (x: number, z: number): number | null => {
    const epsg = worldToEpsg(x, z, offset);
    return opts.heightAt(epsg.x, epsg.y);
  };
  const movement = createFpsMovement(camera, {
    eyeHeight: EYE_HEIGHT,
    groundHeight: terrainWorld,
    resolveStep: opts.resolveStep,
    ease: INPUT_TAU,
  });
  const calm = opts.calm ?? (() => false);
  const flight = createCameraFlight(camera, calm);
  /** The mode a scenic glide settles into on the frame it lands. */
  let pendingMode: MovementMode | null = null;
  /** What the camera circles once the glide has landed. */
  let pendingCircle: Vector3 | null = null;
  /**
   * A drag looks about in this glide rather than stopping it in mid-air:
   * a landing, a take-off, a trip on foot, a told walk's.
   */
  let lookAbout = false;
  /** the glide changes the ground (a landing, a take-off): the rest of the
   *  zoom that set it off is spent */
  let switching = false;
  /** this pinch has landed or taken off: its fingers must lift first */
  let pinchSpent = false;
  /** what two fingers hold; null until they turn or tilt */
  let pairAt: Ndc = CENTRE;
  let pairPivot: Vector3 | null = null;
  /** how far they have turned since they came down (rad) */
  let pairTurn = 0;
  /** what Q and E circle while held, and how fast now */
  let keyPivot: Vector3 | null = null;
  let keyCircle = 0;
  /** the views before the jumps, the latest last */
  const views: CameraState[] = [];
  let followAim: FollowAim | null = null;
  /** world x/z the camera eases towards in live mode */
  let followPos: { x: number; z: number } | null = null;
  const dir = new Vector3();
  const euler = new Euler(0, 0, 0, "YXZ");

  // where a tile's terrain has not landed, the plate's coarse ground,
  // then the lowest terrain so far
  const groundAt = (epsgX: number, epsgY: number): number =>
    opts.heightAt(epsgX, epsgY) ??
    opts.coarseHeightAt?.(epsgX, epsgY) ??
    opts.groundFloor();
  const groundWorld = (x: number, z: number): number => {
    const epsg = worldToEpsg(x, z, offset);
    return groundAt(epsg.x, epsg.y);
  };
  const { solids } = opts;

  /**
   * A walker standing at world (x, z) is outside every building. Where no
   * terrain has landed yet the height to test at is unknown (the floor may
   * lie under a building's base): free until it lands.
   */
  const standsFree = (x: number, z: number): boolean => {
    const epsg = worldToEpsg(x, z, offset);
    const ground = opts.heightAt(epsg.x, epsg.y);
    if (!solids || ground === null) {
      return true;
    }
    return (
      solids.roofAbove(x, ground + KNEE_HEIGHT, z) === null &&
      solids.roofAbove(x, ground + EYE_HEIGHT, z) === null
    );
  };

  /**
   * `pos` with its x/z set out of the building it stands in (same height
   * above the ground), or null when there is no free spot near.
   */
  const standOutside = (pos: Xyz): Xyz | null => {
    const out = nearestFree(pos.x, pos.z, standsFree);
    if (!out) {
      return null;
    }
    if (out.x === pos.x && out.z === pos.z) {
      return pos;
    }
    const rise = groundWorld(out.x, out.z) - groundWorld(pos.x, pos.z);
    return { x: out.x, y: pos.y + rise, z: out.z };
  };

  /** `pos` lifted clear of the ground and out of any roof above it. */
  const liftClear = (pos: Xyz): Xyz => ({
    x: pos.x,
    y: clearHeight(
      pos.y,
      groundWorld(pos.x, pos.z),
      (y) => solids?.roofAbove(pos.x, y, pos.z) ?? null
    ),
    z: pos.z,
  });

  /**
   * Where `pos` is clear: a stander (`stand`) is set out beside the
   * building, then anything is lifted clear. `stand` comes back false when
   * nowhere near was free to stand — the pose has to fly.
   */
  const clearOf = (pos: Xyz, stand: boolean): { pos: Xyz; stand: boolean } => {
    const out = stand ? standOutside(pos) : null;
    return { pos: liftClear(out ?? pos), stand: stand && out !== null };
  };

  /** The lowest height a glide may pass at over world (x, z). */
  const glideFloor = (x: number, z: number): number =>
    Math.max(
      groundWorld(x, z) + GROUND_CLEARANCE,
      (solids?.topAt(x, z) ?? Number.NEGATIVE_INFINITY) + ROOF_CLEARANCE
    );

  const getPose = (): PlayerPose => {
    camera.getWorldDirection(dir);
    const epsg = worldToEpsg(camera.position.x, camera.position.z, offset);
    return {
      epsgX: epsg.x,
      epsgY: epsg.y,
      heading: headingPitchOf(dir).heading,
    };
  };

  const cameraState = (): CameraState => {
    camera.getWorldDirection(dir);
    const { heading, pitch } = headingPitchOf(dir);
    const { x, y, z } = camera.position;
    const epsg = worldToEpsg(x, z, offset);
    return {
      mode: movement.getMode(),
      pos: { x, y, z },
      epsg: { x: epsg.x, y: epsg.y },
      headingDeg: heading * RAD2DEG,
      pitchDeg: pitch * RAD2DEG,
      fov: camera.fov,
    };
  };

  /** After a jump: callers may raycast (demolish) before the next frame. */
  const poseJumped = () => {
    // A push still coasting, and what a hand holds, belong to where the
    // camera was.
    movement.rest();
    grip.stop();
    grip.loosen();
    camera.updateMatrixWorld(true);
    opts.onPose?.(getPose());
  };

  const cancelGlide = () => {
    flight.cancel();
    pendingMode = null;
    pendingCircle = null;
    lookAbout = false;
    switching = false;
    goal = null;
    grip.stop();
  };

  /** Mode change without touching the glide — the glide itself uses it. */
  const settle = (mode: MovementMode) => {
    movement.setMode(mode);
    if (mode === "walk") {
      movement.snapToGround();
    }
    opts.onModeChange?.(mode);
  };

  /**
   * Keeps the camera clear where it is now: a walker (`stand`) is set out
   * of a building, anything else lifted out of it and off the ground.
   * Nowhere near to stand, a walker takes off and hovers over the roof.
   */
  const keepClear = (stand: boolean) => {
    const p = camera.position;
    const clear = clearOf({ x: p.x, y: p.y, z: p.z }, stand);
    if (stand && !clear.stand && movement.getMode() === "walk") {
      settle("fly");
    }
    p.set(clear.pos.x, clear.pos.y, clear.pos.z);
  };

  /** The first thing along a world ray from the camera: the ground, or a
   *  building before it; null for the sky, or off every tile. */
  const hitAlong = (towards: Vector3, readyOnly: boolean): GripHit | null => {
    const from = camera.position;
    const ground = groundRayDistance(from, towards, terrainWorld, {
      far: DOLLY_RAY_FAR,
    });
    const building =
      solids?.along?.(from, towards, ground ?? DOLLY_RAY_FAR, readyOnly) ??
      null;
    if (building !== null) {
      return { building: true, distance: building };
    }
    return ground === null ? null : { building: false, distance: ground };
  };

  const level = new Vector3();
  const grip = createCameraGrip(camera, {
    calm,
    groundAt: groundWorld,
    // a drag on a tile not indexed yet takes what lies behind it
    hitAlong: (towards) => hitAlong(towards, true),
    keepClear: () => keepClear(false),
    moveBy: (by) => {
      level.set(by.x, 0, by.z);
      camera.position.add(
        opts.resolveStep ? opts.resolveStep(camera.position, level) : level
      );
      camera.position.y += by.y;
      keepClear(false);
    },
  });

  /** The view's compass heading and pitch, in degrees. */
  const aimDeg = (): { headingDeg: number; pitchDeg: number } => {
    camera.getWorldDirection(dir);
    const { heading, pitch } = headingPitchOf(dir);
    return { headingDeg: heading * RAD2DEG, pitchDeg: pitch * RAD2DEG };
  };

  /** the spot on the ground the player's own glide goes to, for the ring
   *  there (goal-ring.ts) */
  let goal: Xyz | null = null;

  /** Starts one of the player's own glides; `look`: see lookAbout. */
  const glideTo = (
    target: FlightTarget,
    look: boolean,
    shape?: { arc: number; duration: number }
  ) => {
    flight.start(target, glideFloor, shape);
    lookAbout = look;
    // A pinch still coasting would otherwise resume once the glide lands,
    // and a hand still down would pull the camera back to what it held.
    movement.rest();
    zoom.reset();
    grip.loosen();
  };

  /** The view now, for *Zurück*: called before a jump. */
  const remember = () => {
    views.push(cameraState());
    if (views.length > VIEWS_MAX) {
      views.shift();
    }
    opts.onBack?.(true);
  };

  /** What a landing asks the city (lib/city/landing.ts). */
  const landing: LandingProbe = {
    isFree: (x, z) => terrainWorld(x, z) !== null && standsFree(x, z),
    roomAhead: (x, z, heading, far) => {
      const d = directionOf(heading, 0);
      return (
        solids?.along?.(
          new Vector3(x, groundWorld(x, z) + EYE_HEIGHT, z),
          new Vector3(d.x, 0, d.z).normalize(),
          far
        ) ?? far
      );
    },
  };

  /** On foot before a front, looking at it; null: nowhere near to stand. */
  const beforeFront = (front: LandingFront): FlightTarget | null => {
    const spot = placeBefore(landing, front, aimDeg().headingDeg * DEG2RAD);
    if (!spot) {
      return null;
    }
    const { away, facing, x, z } = spot;
    const middle =
      front.height === undefined
        ? FRONT_PITCH_DEG
        : Math.atan2(front.height / 2 - EYE_HEIGHT, away) * RAD2DEG;
    // its foot and the street before it stay in the picture
    const foot = Math.atan2(EYE_HEIGHT, away) * RAD2DEG;
    const up = Math.min(
      middle,
      FRONT_PITCH_MAX_DEG,
      camera.fov / 2 - foot - FRONT_STREET_DEG
    );
    return {
      pos: liftClear({ x, y: groundWorld(x, z) + EYE_HEIGHT, z }),
      headingDeg: spot.heading * RAD2DEG,
      pitchDeg: facing ? Math.max(up, 0) : 0,
      fov: camera.fov,
    };
  };

  /** Where a landing ends: before a front the zoom pushed onto, at the
   *  ground it pointed at, else right below. Null: nowhere near to stand. */
  const landingAt = (
    at: { point: Vector3; front: boolean } | null
  ): FlightTarget | null => {
    const heading = aimDeg().headingDeg * DEG2RAD;
    const before = at?.front ? beforeFront(at.point) : null;
    if (before) {
      return before;
    }
    const { x, z } = at?.point ?? camera.position;
    const spot = standOutside({ x, y: groundWorld(x, z) + EYE_HEIGHT, z });
    return spot
      ? {
          pos: liftClear(spot),
          headingDeg: openHeading(landing, spot.x, spot.z, heading) * RAD2DEG,
          pitchDeg: 0,
          fov: camera.fov,
        }
      : null;
  };

  /**
   * Fly → walk: glides down onto the ground — beside a building rather
   * than on its roof — levelling the view and turning it off a wall, so
   * the walker looks down the street and not at their feet. Nowhere near
   * to stand: hovers on.
   */
  const land = (at: { point: Vector3; front: boolean } | null = null) => {
    const target = landingAt(at);
    if (!target) {
      keepClear(true);
      return;
    }
    const p = camera.position;
    const drop = Math.hypot(
      p.x - target.pos.x,
      p.y - target.pos.y,
      p.z - target.pos.z
    );
    glideTo(target, true, {
      arc: 0,
      duration: Math.min(
        LANDING_BASE + LANDING_S_PER_SQRT_M * Math.sqrt(drop),
        LANDING_MAX
      ),
    });
    goal = target.pos;
    switching = true;
  };

  /** Down before a building, or on foot over to it. */
  const standBefore: CameraPose["standBefore"] = (front, aim) => {
    cancelGlide();
    endFollow();
    const place = beforeFront(front);
    if (!place) {
      return;
    }
    remember();
    const target = { ...place, ...aim?.(place) };
    const p = camera.position;
    const way = Math.hypot(
      p.x - target.pos.x,
      p.y - target.pos.y,
      p.z - target.pos.z
    );
    const fromAir = movement.getMode() === "fly";
    if (fromAir) {
      movement.setMode("walk");
      opts.onModeChange?.("walk");
    }
    glideTo(target, true, {
      arc: Math.min(way * TRAVEL_ARC_RATIO, TRAVEL_MAX_ARC),
      duration: travelSeconds(way),
    });
    goal = target.pos;
    switching = fromAir;
  };

  /**
   * Walk → fly: rises to TAKEOFF_HEIGHT over the ground, clear of any roof,
   * and back a little, tipping the view down: the spot one stood on stays
   * in the picture. Straight up in live mode, over the visitor.
   */
  const takeOff = () => {
    const p = camera.position;
    const aim = aimDeg();
    const back = followPos ? 0 : TAKEOFF_BACK;
    const d = directionOf(aim.headingDeg * DEG2RAD, 0);
    const x = p.x - d.x * back;
    const z = p.z - d.z * back;
    const y = Math.max(
      p.y,
      groundWorld(x, z) + TAKEOFF_HEIGHT,
      (solids?.topAt(x, z) ?? Number.NEGATIVE_INFINITY) + TAKEOFF_OVER_ROOF
    );
    const pos = liftClear({ x, y, z });
    if (pos.y - p.y < 1) {
      keepClear(false);
      return;
    }
    glideTo(
      {
        pos,
        headingDeg: aim.headingDeg,
        pitchDeg: TAKEOFF_PITCH_DEG,
        fov: camera.fov,
      },
      true,
      { arc: 0, duration: TAKEOFF_DURATION }
    );
    switching = true;
  };

  /**
   * A switch between walking and flying is animated: a landing or a
   * take-off. The mode is the new one at once (the HUD follows the press);
   * the glide only carries the camera there.
   */
  const setMovementMode = (
    mode: MovementMode,
    at: { point: Vector3; front: boolean } | null = null
  ) => {
    const was = movement.getMode();
    cancelGlide();
    if (mode === was) {
      settle(mode);
      keepClear(mode === "walk");
      return;
    }
    movement.setMode(mode);
    opts.onModeChange?.(mode);
    grip.loosen();
    if (mode === "walk") {
      land(at);
    } else {
      takeOff();
    }
  };

  const setFov = (fov: number) => {
    cancelGlide();
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };

  /**
   * Where a viewpoint puts the camera, on the ground as it stands now and
   * clear of it — beside a building rather than in it on foot, over its
   * roof in the air.
   */
  const targetOf = (
    viewpoint: ViewpointGeometry,
    ground?: number
  ): FlightTarget => {
    const { x, y } = viewpoint.epsg;
    const w = epsgToWorld(x, y, offset);
    const { pos } = clearOf(
      {
        x: w.x,
        y: (ground ?? groundAt(x, y)) + viewpoint.aboveGround,
        z: w.z,
      },
      viewpoint.mode === "walk"
    );
    return {
      pos,
      headingDeg: viewpoint.headingDeg,
      pitchDeg: clampPitch(viewpoint.pitchDeg * DEG2RAD) * RAD2DEG,
      fov: viewpoint.fov,
    };
  };

  /** Turns the camera to look along a heading and a pitch (radians). */
  const lookAlong = (heading: number, pitch: number) => {
    const d = directionOf(heading, pitch);
    camera.lookAt(
      camera.position.x + d.x,
      camera.position.y + d.y,
      camera.position.z + d.z
    );
  };

  /** Eases the view towards the phone's aim by one step of `dt` seconds. */
  const followStep = (aim: FollowAim, dt: number) => {
    camera.getWorldDirection(dir);
    const now = headingPitchOf(dir);
    const t = 1 - Math.exp(-dt / FOLLOW_TAU);
    const heading = easeAngleDeg(now.heading * RAD2DEG, aim.headingDeg, t);
    const pitch = clampPitch(
      (now.pitch * RAD2DEG + (aim.pitchDeg - now.pitch * RAD2DEG) * t) * DEG2RAD
    );
    lookAlong(heading * DEG2RAD, pitch);
  };

  /** Eases the camera towards the live position by one step. */
  const followPositionStep = (to: { x: number; z: number }, dt: number) => {
    const t = 1 - Math.exp(-dt / FOLLOW_POSITION_TAU);
    camera.position.x += (to.x - camera.position.x) * t;
    camera.position.z += (to.z - camera.position.z) * t;
  };

  /** The player took over by hand: live mode ends, the HUD hears of it. */
  const endFollow = () => {
    if (followAim || followPos) {
      followAim = null;
      followPos = null;
      opts.onFollowEnd?.();
    }
  };

  /** A drag or a look: the glide under way stops, or carries on and lets
   *  the player look about (`lookAbout`). */
  const takeView = () => {
    if (lookAbout) {
      flight.releaseLook();
    } else {
      cancelGlide();
    }
    endFollow();
  };

  /** Yaw/pitch the view by radians; the player took the wheel. */
  const rotate = (yaw: number, pitch: number) => {
    takeView();
    euler.setFromQuaternion(camera.quaternion);
    euler.y += yaw;
    euler.x = clampPitch(euler.x + pitch);
    euler.z = 0;
    camera.quaternion.setFromEuler(euler);
  };

  const zoom = createCameraZoom(camera, {
    movement,
    groundAt: groundWorld,
    hitAlong: (towards) => hitAlong(towards, false),
    onLand: (at) => {
      pinchSpent = true;
      setMovementMode("walk", at);
    },
    onLift: () => {
      pinchSpent = true;
      setMovementMode("fly");
    },
    onThreshold: opts.onThreshold,
  });

  const dolly = (amount: number, at?: Ndc) => {
    if (amount === 0 || !Number.isFinite(amount) || switching) {
      return;
    }
    cancelGlide();
    // Live in the air (a drone over the visitor): higher and lower is the
    // one thing live mode leaves to the player.
    if (followPos && movement.getMode() === "fly") {
      zoom.by(amount, null);
      return;
    }
    // (a walker's zoom out takes off, which live mode survives too)
    if (movement.getMode() === "fly" || amount > 0) {
      endFollow();
    }
    zoom.by(amount, at);
  };

  const travelTo = (point: Xyz) => {
    cancelGlide();
    endFollow();
    remember();
    const p = camera.position;
    const aim = aimDeg();
    const walking = movement.getMode() === "walk";
    const pos = walking
      ? clearOf(
          {
            x: point.x,
            y: groundWorld(point.x, point.z) + EYE_HEIGHT,
            z: point.z,
          },
          true
        ).pos
      : liftClear({
          x: p.x + (point.x - p.x) * FLY_TRAVEL_SHARE,
          y: p.y + (point.y - p.y) * FLY_TRAVEL_SHARE,
          z: p.z + (point.z - p.z) * FLY_TRAVEL_SHARE,
        });
    const dist = Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z);
    glideTo(
      {
        pos,
        headingDeg: aim.headingDeg,
        // On foot the trip ends looking ahead; in the air the aim holds, so
        // the tapped spot stays put on screen.
        pitchDeg: walking ? 0 : aim.pitchDeg,
        fov: camera.fov,
      },
      walking,
      {
        arc: walking ? Math.min(dist * TRAVEL_ARC_RATIO, TRAVEL_MAX_ARC) : 0,
        duration: travelSeconds(dist),
      }
    );
    goal = walking ? pos : point;
  };

  const glideToSpot = (epsgX: number, epsgY: number) => {
    cancelGlide();
    endFollow();
    remember();
    const p = camera.position;
    const w = epsgToWorld(epsgX, epsgY, offset);
    const ground = groundAt(epsgX, epsgY);
    const walking = movement.getMode() === "walk";
    const above = walking ? EYE_HEIGHT : p.y - groundWorld(p.x, p.z);
    const aim = aimDeg();
    glideTo(
      {
        pos: clearOf({ x: w.x, y: ground + above, z: w.z }, walking).pos,
        headingDeg: aim.headingDeg,
        pitchDeg: walking ? 0 : aim.pitchDeg,
        fov: camera.fov,
      },
      walking
    );
    goal = { x: w.x, y: ground, z: w.z };
  };

  const back = () => {
    const to = views.pop();
    if (!to) {
      return;
    }
    cancelGlide();
    endFollow();
    settle("fly");
    glideTo(
      {
        pos: liftClear(to.pos),
        headingDeg: to.headingDeg,
        pitchDeg: to.pitchDeg,
        fov: to.fov,
      },
      false
    );
    pendingMode = to.mode;
    opts.onBack?.(views.length > 0);
  };

  const north = () => {
    cancelGlide();
    endFollow();
    camera.getWorldDirection(dir);
    const { heading } = headingPitchOf(dir);
    // the shorter way round
    const turn = Math.atan2(Math.sin(heading), Math.cos(heading));
    grip.swing(
      movement.getMode() === "walk"
        ? camera.position.clone()
        : grip.pivotAt(CENTRE),
      turn,
      NORTH_S
    );
  };

  /** Q and E in the air: the view circles what its middle looks at, as
   *  long as the key is held. */
  const circleByKeys = (dt: number) => {
    const want = movement.circleInput();
    keyCircle += (want - keyCircle) * (1 - Math.exp(-dt / INPUT_TAU));
    if (want === 0 && Math.abs(keyCircle) < 0.01) {
      keyCircle = 0;
      keyPivot = null;
      return;
    }
    keyPivot ??= grip.pivotAt(CENTRE);
    // E turns the heading on clockwise, as on foot and in Modell
    grip.orbit(keyPivot, -keyCircle * KEY_CIRCLE_RADIANS_PER_S * dt, 0);
  };

  /** Keys, stick and the zoom move the camera; what a hand holds in the
   *  air comes along with the keys (flying on while one drags). */
  const moveByKeys = (dt: number) => {
    const zooming = movement.pendingDolly(level).lengthSq() > 0;
    level.copy(camera.position);
    movement.update(dt);
    if (!zooming) {
      grip.carry(level.subVectors(camera.position, level));
    }
  };

  return {
    getMode: movement.getMode,
    glideToSpot,
    getGlideTarget: () => {
      const to = flight.destination();
      if (!to) {
        return null;
      }
      const epsg = worldToEpsg(to.x, to.z, offset);
      return { epsgX: epsg.x, epsgY: epsg.y };
    },
    getPose,
    getCameraState: cameraState,
    // A jump or a glide the player asked for ends live mode (endFollow):
    // the GPS follow would otherwise ease the camera back 1–3 s later.
    // placeAt is the one that puts the player at the GPS fix — not these.
    applyCameraState: (s) => {
      cancelGlide();
      endFollow();
      // Fly first so the ground clamp doesn't yank an aerial pose down to eye
      // height before the frame even renders.
      settle(s.mode);
      camera.position.set(s.pos.x, s.pos.y, s.pos.z);
      lookAlong(s.headingDeg * DEG2RAD, clampPitch(s.pitchDeg * DEG2RAD));
      if (s.fov > 0) {
        camera.fov = s.fov;
        camera.updateProjectionMatrix();
      }
      keepClear(s.mode === "walk");
      poseJumped();
    },
    teleportTo: (epsgX, epsgY) => {
      cancelGlide();
      endFollow();
      const w = epsgToWorld(epsgX, epsgY, offset);
      camera.position.set(w.x, groundAt(epsgX, epsgY) + EYE_HEIGHT, w.z);
      // Level the view (keep the compass heading, drop pitch/roll) — after
      // an aerial pose the player would otherwise stare at the ground.
      euler.setFromQuaternion(camera.quaternion);
      euler.x = 0;
      euler.z = 0;
      camera.quaternion.setFromEuler(euler);
      // A teleport stands the player there, whichever the mode.
      keepClear(true);
      poseJumped();
    },
    flyTo: (position, lookAt) => {
      cancelGlide();
      endFollow();
      settle("fly");
      camera.position.set(position.x, position.y, position.z);
      camera.lookAt(lookAt.x, lookAt.y, lookAt.z);
      keepClear(false);
      poseJumped();
    },
    captureViewpoint: () => {
      camera.getWorldDirection(dir);
      const { heading, pitch } = headingPitchOf(dir);
      const epsg = worldToEpsg(camera.position.x, camera.position.z, offset);
      return {
        epsg: { x: epsg.x, y: epsg.y },
        aboveGround: camera.position.y - groundAt(epsg.x, epsg.y),
        headingDeg: heading * RAD2DEG,
        pitchDeg: pitch * RAD2DEG,
        fov: camera.fov,
        mode: movement.getMode(),
      };
    },
    flyToViewpoint: (
      viewpoint,
      { circle, ground, lookAround = false, onProgress, pace } = {}
    ) => {
      cancelGlide();
      endFollow();
      // a told walk goes on and on; everything else is a jump to come back from
      if (!lookAround) {
        remember();
      }
      // Fly during the glide so the ground clamp can't fight the vertical arc;
      // pendingMode restores walk (and snaps to the ground) once it settles.
      settle("fly");
      const seconds = flight.start(targetOf(viewpoint, ground), glideFloor, {
        onProgress,
        pace,
      });
      pendingMode = viewpoint.mode;
      pendingCircle = circle ? new Vector3(circle.x, circle.y, circle.z) : null;
      lookAbout = lookAround;
      movement.rest();
      zoom.reset();
      grip.loosen();
      return seconds;
    },
    placeAt: (viewpoint) => {
      cancelGlide();
      const target = targetOf(viewpoint);
      camera.position.set(target.pos.x, target.pos.y, target.pos.z);
      lookAlong(target.headingDeg * DEG2RAD, target.pitchDeg * DEG2RAD);
      camera.fov = target.fov;
      camera.updateProjectionMatrix();
      settle(viewpoint.mode);
      keepClear(viewpoint.mode === "walk");
      poseJumped();
    },
    cancelGlide,
    step: (dt) => {
      zoom.step(dt);
      // A scenic flight, while active, owns the camera — player movement is
      // suspended so input can't tug against the tween. Its path is planned
      // over what it knew at the start; a tile that landed since is caught
      // here, frame by frame.
      if (flight.update(dt)) {
        keepClear(false);
        return;
      }
      lookAbout = false;
      switching = false;
      if (pendingMode) {
        settle(pendingMode);
        pendingMode = null;
      }
      if (pendingCircle) {
        grip.circle(pendingCircle, CIRCLE_RADIANS_PER_S);
        pendingCircle = null;
      }
      if (followAim) {
        followStep(followAim, dt);
      }
      if (followPos) {
        followPositionStep(followPos, dt);
      }
      const turn = movement.turnInput();
      if (turn !== 0) {
        rotate(-turn * KEY_TURN_RADIANS_PER_S * dt, 0);
      }
      circleByKeys(dt);
      grip.step(dt);
      moveByKeys(dt);
      // Also catches the world changing under a still camera: a finer
      // terrain or a building tile landing where the player stands.
      keepClear(movement.getMode() === "walk");
    },
    setMovementMode,
    setFollowAim: (aim) => {
      followAim = aim;
    },
    setFollowPosition: (epsg) => {
      if (!epsg) {
        followPos = null;
        return;
      }
      const at = epsgToWorld(epsg.x, epsg.y, offset);
      // A fix indoors (at home, in a shop) follows to the door, not inside.
      const w =
        movement.getMode() === "walk"
          ? (standOutside({ x: at.x, y: 0, z: at.z }) ?? { x: at.x, z: at.z })
          : at;
      followPos = { x: w.x, z: w.z };
      const far =
        Math.hypot(w.x - camera.position.x, w.z - camera.position.z) >
        FOLLOW_SNAP_M;
      if (far) {
        camera.position.x = w.x;
        camera.position.z = w.z;
        if (movement.getMode() === "walk") {
          movement.snapToGround();
        }
        keepClear(movement.getMode() === "walk");
        poseJumped();
      }
    },
    toggleMode: () =>
      setMovementMode(movement.getMode() === "walk" ? "fly" : "walk"),
    press: (code) => {
      if (MOVEMENT_KEYS.has(code)) {
        cancelGlide();
        endFollow();
        movement.press(code);
      }
    },
    release: movement.release,
    releaseAll: movement.releaseAll,
    setMoveInput: (x, y, fast) => {
      if (x !== 0 || y !== 0) {
        cancelGlide();
        endFollow();
      }
      movement.setAnalog(x, y, fast);
    },
    setClimbInput: (v) => {
      // (the height is what live mode leaves to the player: it goes on)
      if (v !== 0) {
        cancelGlide();
      }
      movement.setClimb(v);
    },
    look: (dxPx, dyPx) =>
      rotate(-dxPx * MOUSE_RADIANS_PER_PX, -dyPx * MOUSE_RADIANS_PER_PX),
    halt: () => {
      grip.stop();
      movement.rest();
    },
    grab: (at, hand) => {
      const lookOnly = lookAbout || movement.getMode() === "walk";
      takeView();
      movement.rest();
      zoom.reset();
      grip.grab(at, hand, lookOnly);
    },
    drag: grip.drag,
    // (a look about during a glide has nothing to run out in: the glide
    // carries the camera on, and once it lands the view stands)
    letGo: (stillMs) =>
      grip.release(flight.isActive() ? Number.POSITIVE_INFINITY : stillMs),
    beginPair: (at) => {
      pinchSpent = false;
      pairTurn = 0;
      pairAt = at;
      pairPivot = null;
    },
    pinch: (units, at) => {
      if (!pinchSpent) {
        dolly(units, at);
      }
    },
    orbitPair: (turn, tilt) => {
      if (lookAbout || movement.getMode() === "walk") {
        return;
      }
      // Live, two fingers change the height; only a turn that is meant
      // takes the view back.
      pairTurn += turn;
      const live = followAim !== null || followPos !== null;
      if (live && tilt === 0 && Math.abs(pairTurn) < LIVE_TURN) {
        return;
      }
      cancelGlide();
      endFollow();
      pairPivot ??= grip.pivotAt(pairAt);
      grip.orbit(pairPivot, turn, tilt);
    },
    back,
    north,
    moving: () =>
      flight.isActive() ||
      grip.moving() ||
      movement.moving() ||
      keyCircle !== 0,
    dolly,
    travelTo,
    standBefore,
    goal: () => (flight.isActive() ? goal : null),
    zoomBy: (ratio) => setFov(nextFov(camera.fov, ratio)),
  };
}
