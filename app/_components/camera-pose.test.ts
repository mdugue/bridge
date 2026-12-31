import { expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three/webgpu";
import { EYE_HEIGHT, PITCH_LIMIT, RAD2DEG } from "@/lib/city/pose";
import { createCameraPose } from "./camera-pose";
import type { Ndc } from "./camera-grip";
import type {
  CameraPose,
  CameraPoseOptions,
  CameraSolids,
} from "./camera-pose";
import type { ZoomThreshold } from "./camera-zoom";
import type { MovementMode } from "./fps-movement";
import type { Viewpoint } from "@/lib/city/site";

const OFFSET = { cx: 412_000, cy: 5_657_000 };
const GROUND = 100;

const VIEW: Viewpoint = {
  id: "test",
  label: "Test",
  description: "",
  mode: "walk",
  epsg: { x: 412_300, y: 5_657_200 },
  aboveGround: EYE_HEIGHT,
  headingDeg: 90,
  pitchDeg: 0,
  fov: 62,
};

function rig(overrides: Partial<CameraPoseOptions> = {}) {
  const camera = new PerspectiveCamera(55, 1, 0.3, 6000);
  const modes: MovementMode[] = [];
  const poses: number[] = [];
  const pose = createCameraPose(camera, {
    groundFloor: () => GROUND - 20,
    heightAt: () => GROUND,
    offset: OFFSET,
    onModeChange: (m) => {
      modes.push(m);
    },
    onPose: (p) => {
      poses.push(p.epsgX);
    },
    ...overrides,
  });
  pose.teleportTo(OFFSET.cx, OFFSET.cy);
  return { camera, modes, pose, poses };
}

/** Runs the loop until nothing moves any more (a glide lands in < 4 s). */
function settle(pose: ReturnType<typeof rig>["pose"], frames = 300) {
  for (let i = 0; i < frames; i += 1) {
    pose.step(1 / 60);
  }
}

/** The test's picture: 800 × 800 CSS px. */
const PX = 800;

/** A slow drag of the first hand from a screen point (NDC), in CSS px;
 *  still for `stillMs` before it lets go (null: held on). */
function drag(
  pose: CameraPose,
  dx: number,
  dy: number,
  {
    at = { x: 0, y: 0 },
    hand = "first",
    ms = 1000,
    stillMs = 1000,
  }: {
    at?: Ndc;
    hand?: "first" | "second";
    ms?: number;
    stillMs?: number | null;
  } = {}
) {
  pose.grab(at, hand);
  const steps = 10;
  for (let i = 1; i <= steps; i += 1) {
    pose.drag({
      x: at.x + ((dx * i) / steps / PX) * 2,
      y: at.y - ((dy * i) / steps / PX) * 2,
      dx: dx / steps,
      dy: dy / steps,
      ms: ms / steps,
    });
  }
  if (stillMs !== null) {
    pose.letGo(stillMs);
  }
}

/** Where a world point stands in the picture (NDC). */
function seen(camera: PerspectiveCamera, p: Vector3) {
  camera.updateMatrixWorld();
  const { x, y } = p.clone().project(camera);
  return { x, y };
}

/** The ground point under a screen point. */
function groundUnder(camera: PerspectiveCamera, at: Ndc): Vector3 {
  camera.updateMatrixWorld();
  const ray = new Vector3(at.x, at.y, 0.5)
    .unproject(camera)
    .sub(camera.position)
    .normalize();
  return camera.position
    .clone()
    .addScaledVector(ray, (camera.position.y - GROUND) / -ray.y);
}

test("the spawn stands at the recenter point, on the ground, facing north", () => {
  const { camera, pose, poses } = rig();
  expect(camera.position.x).toBeCloseTo(0, 10);
  expect(camera.position.z).toBeCloseTo(0, 10);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 10);
  const p = pose.getPose();
  expect(p.epsgX).toBe(OFFSET.cx);
  expect(p.epsgY).toBe(OFFSET.cy);
  expect(p.heading).toBeCloseTo(0, 10);
  expect(poses).toEqual([OFFSET.cx]);
});

test("teleport levels the view, keeps the heading and falls back to the floor off the DGM", () => {
  const { camera, pose } = rig({
    heightAt: (x) => (x > 412_500 ? null : GROUND),
  });
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: 300, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 120,
    pitchDeg: -60,
    fov: 55,
  });
  pose.teleportTo(412_200, 5_657_100);
  const s = pose.getCameraState();
  expect(s.headingDeg).toBeCloseTo(120, 6);
  expect(s.pitchDeg).toBeCloseTo(0, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 10);
  expect(s.epsg).toEqual({ x: 412_200, y: 5_657_100 });

  pose.teleportTo(412_800, 5_657_100);
  expect(camera.position.y).toBeCloseTo(GROUND - 20 + EYE_HEIGHT, 10);
});

test("a camera state round-trips through apply and capture", () => {
  const { pose, modes } = rig();
  const target = {
    mode: "fly" as const,
    pos: { x: 120, y: 180, z: -40 },
    epsg: { x: 0, y: 0 },
    headingDeg: -150,
    pitchDeg: -22,
    fov: 48,
  };
  pose.applyCameraState(target);
  const s = pose.getCameraState();
  expect(s.mode).toBe("fly");
  expect(s.pos).toEqual(target.pos);
  expect(s.epsg).toEqual({ x: OFFSET.cx + 120, y: OFFSET.cy + 40 });
  expect(s.headingDeg).toBeCloseTo(target.headingDeg, 6);
  expect(s.pitchDeg).toBeCloseTo(target.pitchDeg, 6);
  expect(s.fov).toBe(48);
  expect(modes.at(-1)).toBe("fly");
});

test("a walk-mode state lands where it says and stays on the ground", () => {
  const { camera, pose } = rig();
  pose.applyCameraState({
    mode: "walk",
    pos: { x: 50, y: GROUND + EYE_HEIGHT, z: -30 },
    epsg: { x: 0, y: 0 },
    headingDeg: 10,
    pitchDeg: -5,
    fov: 0,
  });
  // fov <= 0 keeps the current FOV (older snapshots carry none).
  expect(camera.fov).toBe(55);
  pose.step(1 / 60);
  expect(pose.getMode()).toBe("walk");
  expect(camera.position.x).toBeCloseTo(50, 10);
  expect(camera.position.z).toBeCloseTo(-30, 10);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
});

test("pitch is clamped at every entry, so a drag never snaps the view", () => {
  const { pose } = rig();
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: 300, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: -89,
    fov: 55,
  });
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-PITCH_LIMIT * RAD2DEG, 4);
  pose.flyToViewpoint({ ...VIEW, pitchDeg: 89 });
  settle(pose);
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(PITCH_LIMIT * RAD2DEG, 4);
});

test("a scenic glide lands on the viewpoint in its mode", () => {
  const { camera, pose, modes } = rig();
  pose.flyToViewpoint(VIEW);
  expect(pose.getMode()).toBe("fly");
  settle(pose);
  const s = pose.getCameraState();
  expect(s.mode).toBe("walk");
  expect(modes.at(-1)).toBe("walk");
  expect(s.epsg.x).toBeCloseTo(VIEW.epsg.x, 6);
  expect(s.epsg.y).toBeCloseTo(VIEW.epsg.y, 6);
  expect(s.headingDeg).toBeCloseTo(90, 6);
  expect(s.fov).toBeCloseTo(62, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
});

test("a drag mid-glide takes the wheel: the glide stops where it is", () => {
  const { camera, pose } = rig();
  pose.flyToViewpoint(VIEW);
  pose.step(0.5);
  const midway = camera.position.clone();
  drag(pose, 40, 0);
  const headingAfterDrag = pose.getPose().heading;
  settle(pose);
  // Still in fly mode (the pending walk landing was dropped with the glide),
  // so the position holds and the drag's heading survives.
  expect(pose.getMode()).toBe("fly");
  expect(camera.position.distanceTo(midway)).toBeLessThan(1e-9);
  expect(pose.getPose().heading).toBeCloseTo(headingAfterDrag, 10);
  expect(headingAfterDrag * RAD2DEG).toBeLessThan(90);
});

test("a walk's glide lets a drag look about and still lands on its stop", () => {
  const { camera, pose } = rig();
  pose.flyToViewpoint(VIEW, { lookAround: true, pace: 2.2 });
  pose.step(0.5);
  drag(pose, 40, 0);
  const headingAfterDrag = pose.getPose().heading;
  settle(pose);
  // it carried on to the stop and landed on foot, the drag's heading kept
  expect(pose.getMode()).toBe("walk");
  expect(pose.getCameraState().epsg.x).toBeCloseTo(VIEW.epsg.x, 6);
  expect(pose.getCameraState().epsg.y).toBeCloseTo(VIEW.epsg.y, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  expect(pose.getPose().heading).toBeCloseTo(headingAfterDrag, 6);
});

test("a camera state applied mid-glide wins: the glide does not take the camera back", () => {
  const { pose } = rig();
  pose.flyToViewpoint(VIEW);
  pose.step(0.5);
  const target = {
    mode: "fly" as const,
    pos: { x: -40, y: 160, z: 30 },
    epsg: { x: 0, y: 0 },
    headingDeg: 200,
    pitchDeg: -15,
    fov: 55,
  };
  pose.applyCameraState(target);
  settle(pose);
  // VIEW is a walk viewpoint: a glide left running would land there on foot.
  const s = pose.getCameraState();
  expect(s.mode).toBe("fly");
  expect(s.pos).toEqual(target.pos);
  expect(s.headingDeg).toBeCloseTo(-160, 6);
  expect(s.fov).toBe(55);
});

test("a movement key or the stick cancels the glide; other keys and a centred stick do not", () => {
  const quiet = rig();
  quiet.pose.flyToViewpoint(VIEW);
  quiet.pose.press("KeyR");
  quiet.pose.setMoveInput(0, 0);
  settle(quiet.pose);
  expect(quiet.pose.getMode()).toBe("walk");

  const keyed = rig();
  keyed.pose.flyToViewpoint(VIEW);
  keyed.pose.step(0.2);
  keyed.pose.press("KeyW");
  keyed.pose.release("KeyW");
  settle(keyed.pose);
  expect(keyed.pose.getMode()).toBe("fly");

  const stick = rig();
  stick.pose.flyToViewpoint(VIEW);
  stick.pose.step(0.2);
  stick.pose.setMoveInput(0, 0.5);
  stick.pose.releaseAll();
  settle(stick.pose);
  expect(stick.pose.getMode()).toBe("fly");
});

test("a mode switch mid-glide is the player's choice, not the viewpoint's", () => {
  const { pose } = rig();
  pose.flyToViewpoint(VIEW);
  pose.step(0.2);
  pose.setMovementMode("walk");
  const grounded = pose.getCameraState();
  settle(pose);
  expect(pose.getMode()).toBe("walk");
  expect(pose.getCameraState().epsg.x).toBeCloseTo(grounded.epsg.x, 6);
});

test("toggleMode flips walk and fly and reports each change", () => {
  const { pose, modes } = rig();
  pose.toggleMode();
  expect(pose.getMode()).toBe("fly");
  pose.toggleMode();
  expect(pose.getMode()).toBe("walk");
  expect(modes).toEqual(["fly", "walk"]);
});

test("on foot a drag turns the view: what was under the pointer stays there", () => {
  const { camera, pose } = rig();
  camera.updateMatrixWorld();
  const at = { x: -0.2, y: 0 };
  const spot = new Vector3(at.x, at.y, 0.5).unproject(camera);
  drag(pose, 160, 0, { at });
  // dragging right turns the view left
  expect(pose.getPose().heading).toBeLessThan(0);
  expect(seen(camera, spot).x).toBeCloseTo(0.2, 6);
  expect(camera.position.x).toBe(0);
  // mouse-look follows the mouse; both stop at the steepest view
  pose.look(1000, 0);
  expect(pose.getPose().heading).toBeGreaterThan(0);
  for (let i = 0; i < 10; i += 1) {
    drag(pose, 0, 380);
  }
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(PITCH_LIMIT * RAD2DEG, 4);
  pose.look(0, 100_000);
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-PITCH_LIMIT * RAD2DEG, 4);
});

test("a swipe on foot turns further than a slow drag, and coasts on until a hand comes down", () => {
  const slow = rig();
  drag(slow.pose, -200, 0);
  settle(slow.pose);
  const quick = rig();
  drag(quick.pose, -200, 0, { ms: 100, stillMs: 0 });
  const let_go = quick.pose.getPose().heading;
  expect(let_go).toBeGreaterThan(slow.pose.getPose().heading * 1.5);
  quick.pose.step(1 / 60);
  const coasting = quick.pose.getPose().heading;
  expect(coasting).toBeGreaterThan(let_go);
  quick.pose.halt();
  settle(quick.pose);
  expect(quick.pose.getPose().heading).toBe(coasting);

  // with reduced motion nothing coasts
  const calm = rig({ calm: () => true });
  drag(calm.pose, -200, 0, { ms: 100, stillMs: 0 });
  const held = calm.pose.getPose().heading;
  settle(calm.pose);
  expect(calm.pose.getPose().heading).toBe(held);
});

test("in the air a drag moves the city: the grabbed spot stays under the pointer", () => {
  const { camera, pose } = flyer(190, -35);
  const at = { x: -0.3, y: -0.2 };
  const spot = groundUnder(camera, at);
  drag(pose, 240, 100, { at });
  const now = seen(camera, spot);
  expect(now.x).toBeCloseTo(at.x + 0.6, 3);
  expect(now.y).toBeCloseTo(at.y - 0.25, 3);
  const s = pose.getCameraState();
  expect(s.headingDeg).toBeCloseTo(0, 6);
  expect(s.pitchDeg).toBeCloseTo(-35, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + 190, 6);
});

test("the sky has nothing to hold: there a drag in the air looks", () => {
  const { camera, pose } = flyer(50, 10);
  const from = camera.position.clone();
  drag(pose, 200, 0, { at: { x: 0, y: 0.8 } });
  expect(camera.position.distanceTo(from)).toBe(0);
  expect(pose.getPose().heading).toBeLessThan(0);
});

test("the second hand circles and tilts round what it holds, which stays where it is", () => {
  const { camera, pose } = flyer(150, -40);
  const at = { x: 0.3, y: 0.1 };
  const spot = groundUnder(camera, at);
  drag(pose, 300, 0, { at, hand: "second" });
  expect(Math.abs(pose.getCameraState().headingDeg)).toBeCloseTo(90, 3);
  drag(pose, 0, 60, { at, hand: "second" });
  // pulling down tips the view steeper
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-55, 3);
  const now = seen(camera, spot);
  expect(now.x).toBeCloseTo(at.x, 3);
  expect(now.y).toBeCloseTo(at.y, 3);
});

test("two fingers turn round their middle; on foot they turn nothing", () => {
  const { camera, pose } = flyer(150, -40);
  const at = { x: -0.2, y: 0.1 };
  const spot = groundUnder(camera, at);
  pose.beginPair(at);
  pose.orbitPair(0.4, 0);
  pose.orbitPair(0.4, 0);
  expect(seen(camera, spot).x).toBeCloseTo(at.x, 3);
  expect(pose.getPose().heading).toBeCloseTo(-0.8, 6);
  const walker = rig();
  walker.pose.beginPair(at);
  walker.pose.orbitPair(0.4, 0);
  expect(walker.pose.getPose().heading).toBeCloseTo(0, 10);
});

test("Q and E circle the middle of the picture in the air, and N turns it north", () => {
  const { camera, pose } = flyer(150, -40);
  const spot = groundUnder(camera, { x: 0, y: 0 });
  pose.press("KeyE");
  for (let i = 0; i < 60; i += 1) {
    pose.step(1 / 60);
  }
  pose.release("KeyE");
  settle(pose);
  expect(pose.getPose().heading).toBeGreaterThan(0.9);
  expect(camera.position.y).toBeCloseTo(GROUND + 150, 6);
  expect(seen(camera, spot).x).toBeCloseTo(0, 3);
  pose.north();
  settle(pose);
  expect(pose.getPose().heading).toBeCloseTo(0, 6);
  expect(seen(camera, spot).y).toBeCloseTo(0, 3);
});

test("a key's circle stays where the camera leaves from", () => {
  const { camera, pose } = rig();
  pose.setMovementMode("fly");
  settle(pose);
  pose.press("KeyE");
  settle(pose, 30);
  // let go of while the camera jumps: nothing of the old circle runs out
  pose.release("KeyE");
  pose.flyTo(new Vector3(2000, GROUND + 60, 0), new Vector3(2000, GROUND, -80));
  const there = camera.position.clone();
  settle(pose, 60);
  expect(camera.position.distanceTo(there)).toBeLessThan(1e-6);
  // held through a landing it turns the walker on the spot
  pose.press("KeyE");
  settle(pose, 30);
  pose.setMovementMode("walk");
  settle(pose);
  const stood = camera.position.clone();
  settle(pose, 30);
  expect(camera.position.distanceTo(stood)).toBeLessThan(1e-6);
});

test("Zurück returns to the view before each jump, the latest first", () => {
  const back: boolean[] = [];
  const { camera, pose } = rig({
    onBack: (there) => {
      back.push(there);
    },
  });
  pose.travelTo({ x: 0, y: GROUND, z: -80 });
  settle(pose);
  pose.flyToViewpoint({ ...VIEW, mode: "fly", aboveGround: 60 });
  settle(pose);
  expect(back).toEqual([true, true]);
  pose.back();
  settle(pose);
  expect(pose.getMode()).toBe("walk");
  expect(camera.position.z).toBeCloseTo(-80, 6);
  pose.back();
  settle(pose);
  expect(camera.position.z).toBeCloseTo(0, 6);
  expect(back.at(-1)).toBe(false);
  // nothing left: it stays
  pose.back();
  settle(pose);
  expect(camera.position.z).toBeCloseTo(0, 6);
});

test("standing before a building: down on foot, looking at it, and back", () => {
  const { camera, modes, pose } = rig();
  pose.flyToViewpoint({ ...VIEW, mode: "fly", aboveGround: 60 });
  settle(pose);
  modes.length = 0;
  pose.standBefore({ x: 0, z: 0, height: 20, wallAt: () => 8 });
  // the HUD follows the press, not the landing
  expect(modes).toEqual(["walk"]);
  settle(pose);
  const { x, y, z } = camera.position;
  expect(y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  const { heading } = pose.getPose();
  const off = Math.hypot(x, z);
  expect(Math.sin(heading)).toBeCloseTo(-x / off, 6);
  expect(Math.cos(heading)).toBeCloseTo(z / off, 6);
  pose.back();
  settle(pose);
  expect(pose.getMode()).toBe("fly");
  expect(camera.position.y).toBeCloseTo(GROUND + 60, 6);
});

test("a view's glide can end in a circle round its subject, until any input", () => {
  const { camera, pose } = rig();
  const subject = { x: 300, y: GROUND + 10, z: -300 };
  pose.flyToViewpoint(
    { ...VIEW, mode: "fly", aboveGround: 60, headingDeg: 0, pitchDeg: -25 },
    { circle: subject }
  );
  settle(pose);
  const far = () =>
    Math.hypot(camera.position.x - subject.x, camera.position.z - subject.z);
  const { heading } = pose.getPose();
  const away = far();
  for (let i = 0; i < 60; i += 1) {
    pose.step(1 / 60);
  }
  expect(Math.abs(pose.getPose().heading - heading)).toBeCloseTo(0.22, 3);
  expect(far()).toBeCloseTo(away, 6);
  pose.halt();
  const still = camera.position.clone();
  settle(pose);
  expect(camera.position.distanceTo(still)).toBe(0);
});

test("with reduced motion a glide is a cut", () => {
  const { camera, pose } = rig({ calm: () => true });
  pose.flyToViewpoint(VIEW);
  pose.step(1 / 60);
  pose.step(1 / 60);
  expect(pose.getMode()).toBe("walk");
  expect(camera.position.x).toBeCloseTo(300, 6);
});

test("Alt+wheel zoom is relative to the current FOV and takes the wheel", () => {
  const { camera, pose } = rig();
  pose.zoomBy(1.25);
  expect(camera.fov).toBeCloseTo(44, 10);

  pose.flyToViewpoint(VIEW);
  pose.step(0.2);
  // The glide has begun easing the FOV towards the viewpoint's 62.
  const midGlide = camera.fov;
  pose.zoomBy(1.1);
  settle(pose);
  expect(pose.getMode()).toBe("fly");
  expect(camera.fov).toBeCloseTo(midGlide / 1.1, 10);
});

test("a pinch walks forward along the ground on foot, eased, FOV untouched", () => {
  const { camera, pose } = rig();
  pose.beginPair({ x: 0, y: 0 });
  pose.pinch(Math.log(1.5), { x: 0, y: 0 });
  pose.pinch(Math.log(2 / 1.5), { x: 0, y: 0 });
  pose.step(1 / 60);
  expect(-camera.position.z).toBeLessThan(2);
  settle(pose);
  // Facing north (−z): spreading to twice the distance walks ~10 m ahead.
  expect(camera.position.z).toBeCloseTo(-14 * Math.log(2), 2);
  expect(camera.position.x).toBeCloseTo(0, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 3);
  expect(camera.fov).toBe(55);
});

test("in the air a zoom covers a share of the way left, and comes back from it", () => {
  const { camera, pose } = flyer(200, -45);
  const way = 200 * Math.SQRT2;
  pose.dolly(0.3);
  settle(pose);
  const share = 1 - Math.exp(-0.3 * 1.7);
  expect(-camera.position.z).toBeCloseTo(way * share * Math.SQRT1_2, 1);
  // as far down as ahead along a 45° view
  expect(GROUND + 200 - camera.position.y).toBeCloseTo(-camera.position.z, 1);
  pose.dolly(-0.3);
  settle(pose);
  expect(camera.position.z).toBeCloseTo(0, 1);
  expect(camera.position.y).toBeCloseTo(GROUND + 200, 1);
});

/** Zooms by small notches until the mode changes; the notches it took. */
function notches(
  { camera, pose }: Pick<ReturnType<typeof rig>, "camera" | "pose">,
  by: number,
  at?: Ndc
): number {
  const from = pose.getMode();
  for (let i = 1; i <= 80; i += 1) {
    camera.updateMatrixWorld();
    pose.dolly(by, at);
    for (let k = 0; k < 6; k += 1) {
      pose.step(1 / 60);
    }
    if (pose.getMode() !== from) {
      return i;
    }
  }
  return Number.POSITIVE_INFINITY;
}

test("zooming in all the way lands, after a push the HUD can show", () => {
  const seenPush: (ZoomThreshold | null)[] = [];
  const r = flyer(190, -35, undefined, {
    onThreshold: (at) => {
      seenPush.push(at);
    },
  });
  // a mouse wheel's notch is a seventh of a unit
  const n = notches(r, 1 / 7);
  expect(n).toBeGreaterThan(8);
  expect(n).toBeLessThan(35);
  expect(seenPush[0]?.way).toBe("land");
  expect(seenPush.at(-1)).toBeNull();
  // the rest of the gesture does not walk on
  r.pose.dolly(1);
  settle(r.pose);
  expect(r.pose.getMode()).toBe("walk");
  expect(r.camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 3);
  expect(r.pose.getCameraState().pitchDeg).toBeCloseTo(0, 3);
});

test("zooming out on foot takes off, looking down on where one stood", () => {
  const { camera, pose, modes } = rig();
  const stood = camera.position.clone();
  expect(notches({ camera, pose }, -1 / 7)).toBe(4);
  expect(modes.at(-1)).toBe("fly");
  settle(pose);
  expect(camera.position.y).toBeCloseTo(GROUND + 30, 6);
  const there = seen(camera, stood);
  expect(Math.abs(there.x)).toBeLessThan(0.05);
  expect(Math.abs(there.y)).toBeLessThan(1);
});

test("a push that stopped is forgotten", () => {
  const push: (ZoomThreshold | null)[] = [];
  const { pose } = rig({
    onThreshold: (at) => {
      push.push(at);
    },
  });
  pose.dolly(-0.3);
  expect(push).toHaveLength(1);
  settle(pose);
  expect(push.at(-1)).toBeNull();
  pose.dolly(-0.3);
  settle(pose);
  expect(pose.getMode()).toBe("walk");
});

test("a pinch that landed is spent: its fingers must lift before they walk on", () => {
  const { camera, pose } = flyer(9, -60);
  pose.beginPair({ x: 0, y: 0 });
  pose.pinch(0.5, { x: 0, y: 0 });
  expect(pose.getMode()).toBe("walk");
  settle(pose);
  const landed = camera.position.clone();
  pose.pinch(1, { x: 0, y: 0 });
  settle(pose);
  expect(camera.position.distanceTo(landed)).toBeLessThan(1e-6);
  pose.beginPair({ x: 0, y: 0 });
  pose.pinch(0.3, { x: 0, y: 0 });
  settle(pose);
  expect(camera.position.distanceTo(landed)).toBeGreaterThan(3);
});

test("zoomed onto a facade it lands before it, the front in view", () => {
  // the block's south face, seen from the south
  const wall = (o: Vector3, d: Vector3, far: number) => {
    const t = (BLOCK.z1 - o.z) / d.z;
    const x = o.x + d.x * t;
    const y = o.y + d.y * t;
    return d.z < 0 &&
      t > 0 &&
      t <= far &&
      x > BLOCK.x0 &&
      x < BLOCK.x1 &&
      y < BLOCK.roof
      ? t
      : null;
  };
  const r = rig({ solids: { ...blockSolids, along: wall } });
  r.pose.applyCameraState({
    mode: "fly",
    pos: { x: 150, y: GROUND + 60, z: 20 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: -22,
    fov: 55,
  });
  expect(notches(r, 1 / 7)).toBeLessThan(40);
  settle(r.pose);
  const { x, z } = r.camera.position;
  expect(r.pose.getMode()).toBe("walk");
  expect(buried(r.camera.position)).toBe(false);
  expect(z).toBeGreaterThan(BLOCK.z1 + 4);
  expect(Math.hypot(x - 150, z - BLOCK.z1)).toBeLessThan(46);
  expect(Math.abs(r.pose.getCameraState().headingDeg)).toBeLessThan(60);
});

test("a wheel or a pinch heads for the spot under the pointer, not the centre", () => {
  // On foot, facing north: a notch over the right edge walks north-east,
  // along the ground.
  const walker = rig();
  walker.camera.updateMatrixWorld();
  walker.pose.dolly(1, { x: 0.9, y: 0 });
  settle(walker.pose);
  const w = walker.camera.position;
  expect(w.x).toBeGreaterThan(1);
  expect(-w.z).toBeGreaterThan(1);
  expect(w.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  // the view itself does not turn
  expect(walker.pose.getCameraState().headingDeg).toBeCloseTo(0, 6);

  // In the air the camera runs along the ray under the pointer, so that
  // spot stays where it is on screen while it comes nearer.
  const airborne = rig();
  airborne.pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 200, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: -30,
    fov: 55,
  });
  const { camera } = airborne;
  camera.updateMatrixWorld();
  const at = { x: -0.5, y: -0.4 };
  const spot = new Vector3(at.x, at.y, 0.5).unproject(camera);
  const ray = spot.clone().sub(camera.position).normalize();
  // where that ray meets the ground
  const ground = camera.position
    .clone()
    .addScaledVector(ray, (camera.position.y - GROUND) / -ray.y);
  airborne.pose.dolly(0.5, at);
  settle(airborne.pose);
  camera.updateMatrixWorld();
  const onScreen = ground.clone().project(camera);
  expect(onScreen.x).toBeCloseTo(at.x, 4);
  expect(onScreen.y).toBeCloseTo(at.y, 4);
  expect(camera.position.y).toBeLessThan(GROUND + 200);
});

/** A flyer `above` m over the ground, looking north at `pitchDeg`. */
function flyer(
  above: number,
  pitchDeg: number,
  solids?: CameraSolids,
  more: Partial<CameraPoseOptions> = {}
) {
  const r = rig({ ...(solids ? { solids } : {}), ...more });
  r.pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + above, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg,
    fov: 55,
  });
  r.camera.updateMatrixWorld();
  return r;
}

test("notches still easing in count: two before the camera moves stop as short as two after", () => {
  const quick = flyer(100, -80);
  quick.pose.dolly(0.6);
  quick.pose.dolly(0.6);
  settle(quick.pose);
  const slow = flyer(100, -80);
  slow.pose.dolly(0.6);
  settle(slow.pose);
  slow.camera.updateMatrixWorld();
  slow.pose.dolly(0.6);
  settle(slow.pose);
  const left = 100 * Math.exp(-1.2 * 1.7);
  expect(quick.camera.position.y - GROUND).toBeCloseTo(left, 1);
  expect(slow.camera.position.y - GROUND).toBeCloseTo(left, 1);
});

test("a dolly towards the sky flies level instead of climbing", () => {
  const { camera, pose } = flyer(50, 0);
  for (let i = 0; i < 3; i += 1) {
    pose.dolly(0.2, { x: 0, y: 0.8 });
    settle(pose);
  }
  expect(camera.position.y).toBeCloseTo(GROUND + 50, 6);
  // a share of 250 m a notch, ahead
  expect(-camera.position.z).toBeCloseTo(
    3 * 250 * (1 - Math.exp(-0.2 * 1.7)),
    1
  );
});

test("on foot a dolly towards the ground nearby walks most of the way, not past it", () => {
  const { camera, pose } = rig();
  camera.updateMatrixWorld();
  const at = { x: 0, y: -0.9 };
  const ray = new Vector3(at.x, at.y, 0.5)
    .unproject(camera)
    .sub(camera.position)
    .normalize();
  const spotAhead = EYE_HEIGHT / Math.tan(Math.asin(-ray.y));
  pose.dolly(1, at);
  settle(pose);
  expect(-camera.position.z).toBeCloseTo(spotAhead * 0.8, 1);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 3);
});

test("fly → walk glides down onto the ground and levels the view", () => {
  const { camera, pose, modes } = rig();
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 20, y: GROUND + 150, z: -30 },
    epsg: { x: 0, y: 0 },
    headingDeg: 70,
    pitchDeg: -60,
    fov: 55,
  });
  pose.setMovementMode("walk");
  // The HUD hears of the switch at once…
  expect(modes.at(-1)).toBe("walk");
  expect(pose.getMode()).toBe("walk");
  // …but the camera has not dropped yet: it glides.
  pose.step(1 / 60);
  expect(camera.position.y).toBeGreaterThan(GROUND + 140);
  let last = camera.position.y;
  for (let i = 0; i < 300; i += 1) {
    pose.step(1 / 60);
    expect(camera.position.y).toBeLessThanOrEqual(last + 1e-9);
    last = camera.position.y;
  }
  const s = pose.getCameraState();
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  expect(s.pos.x).toBeCloseTo(20, 6);
  expect(s.pos.z).toBeCloseTo(-30, 6);
  expect(s.headingDeg).toBeCloseTo(70, 4);
  expect(s.pitchDeg).toBeCloseTo(0, 4);
  // what was still turning when it landed is over
  pose.step(1 / 60);
  expect(pose.getCameraState()).toEqual(s);
});

test("a drag during the landing looks around without stopping it", () => {
  const { camera, pose } = rig();
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 150, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: -60,
    fov: 55,
  });
  pose.setMovementMode("walk");
  pose.step(0.3);
  drag(pose, -200, 0);
  const heading = pose.getCameraState().headingDeg;
  settle(pose);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  expect(pose.getCameraState().headingDeg).toBeCloseTo(heading, 6);
});

test("walk → fly takes off to a vantage over the street, looking down onto it", () => {
  const { camera, pose, modes } = rig();
  pose.setMovementMode("fly");
  expect(modes.at(-1)).toBe("fly");
  pose.step(1 / 60);
  expect(camera.position.y).toBeLessThan(GROUND + 10);
  settle(pose);
  expect(camera.position.y).toBeCloseTo(GROUND + 30, 6);
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-24, 4);
  // it backed off, so the spot one stood on stays in the picture
  expect(camera.position.z).toBeCloseTo(27, 6);
  // Already high enough: switching back and forth up there keeps the height.
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 300, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: 10,
    fov: 55,
  });
  pose.setMovementMode("fly");
  settle(pose);
  expect(camera.position.y).toBeCloseTo(GROUND + 300, 6);
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(10, 4);
});

test("a double tap glides on foot to the spot; in the air part of the way along the line of sight", () => {
  const { camera, pose } = rig();
  pose.travelTo({ x: 0, y: GROUND, z: -80 });
  pose.step(1 / 60);
  // A glide, not a jump.
  expect(camera.position.z).toBeGreaterThan(-5);
  settle(pose);
  expect(camera.position.z).toBeCloseTo(-80, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  expect(pose.getMode()).toBe("walk");

  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 100, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 90,
    pitchDeg: -45,
    fov: 55,
  });
  pose.travelTo({ x: 100, y: GROUND, z: 0 });
  settle(pose);
  expect(camera.position.x).toBeCloseTo(60, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + 40, 6);
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-45, 4);
  expect(pose.getMode()).toBe("fly");
});

test("a pinch still coasting stops at a double tap or a teleport", () => {
  const { camera, pose } = rig();
  pose.dolly(1);
  pose.step(1 / 60);
  pose.travelTo({ x: 30, y: GROUND, z: 0 });
  settle(pose);
  expect(camera.position.x).toBeCloseTo(30, 6);
  expect(camera.position.z).toBeCloseTo(0, 6);

  pose.dolly(1);
  pose.step(1 / 60);
  pose.teleportTo(OFFSET.cx + 100, OFFSET.cy);
  settle(pose);
  expect(camera.position.x).toBeCloseTo(100, 6);
  expect(camera.position.z).toBeCloseTo(0, 6);
});

test("a minimap click glides there: on foot to stand, in the air at the same height", () => {
  const { camera, pose } = rig();
  pose.glideToSpot(OFFSET.cx + 400, OFFSET.cy - 300);
  expect(pose.getGlideTarget()).toEqual({
    epsgX: OFFSET.cx + 400,
    epsgY: OFFSET.cy - 300,
  });
  pose.step(1 / 60);
  // A glide, not a jump.
  expect(camera.position.x).toBeLessThan(10);
  settle(pose);
  expect(pose.getGlideTarget()).toBeNull();
  expect(camera.position.x).toBeCloseTo(400, 6);
  expect(camera.position.z).toBeCloseTo(300, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  expect(pose.getMode()).toBe("walk");

  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 120, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 30,
    pitchDeg: -20,
    fov: 55,
  });
  pose.glideToSpot(OFFSET.cx - 500, OFFSET.cy);
  settle(pose);
  expect(camera.position.x).toBeCloseTo(-500, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + 120, 6);
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-20, 4);
  expect(pose.getMode()).toBe("fly");
});

test("flyTo drops the camera at a world position in fly mode, facing the target", () => {
  const { camera, pose, poses } = rig();
  pose.flyTo({ x: 10, y: 250, z: 10 }, { x: 10, y: 100, z: 110 });
  expect(pose.getMode()).toBe("fly");
  expect(camera.position.y).toBe(250);
  expect(poses).toEqual([OFFSET.cx, OFFSET.cx + 10]);
  const s = pose.getCameraState();
  expect(Math.abs(s.headingDeg)).toBeCloseTo(180, 6);
  expect(s.pitchDeg).toBeCloseTo(Math.atan2(-150, 100) * RAD2DEG, 6);
});

test("placeAt lands on a viewpoint at once, in its mode, no glide", () => {
  const { camera, modes, pose, poses } = rig();
  pose.placeAt({
    ...VIEW,
    mode: "fly",
    aboveGround: 70,
    headingDeg: 222,
    pitchDeg: -7,
    fov: 58,
  });
  const s = pose.getCameraState();
  expect(s.mode).toBe("fly");
  expect(modes.at(-1)).toBe("fly");
  expect(s.epsg.x).toBeCloseTo(VIEW.epsg.x, 6);
  expect(s.epsg.y).toBeCloseTo(VIEW.epsg.y, 6);
  expect(camera.position.y).toBeCloseTo(GROUND + 70, 6);
  expect(s.headingDeg).toBeCloseTo(-138, 4); // 222° as a signed bearing
  expect(s.pitchDeg).toBeCloseTo(-7, 4);
  expect(camera.fov).toBe(58);
  expect(poses.at(-1)).toBeCloseTo(VIEW.epsg.x, 6);
  // Nothing left to glide: a step with no input keeps the pose.
  pose.step(1 / 60);
  expect(camera.position.y).toBeCloseTo(GROUND + 70, 6);
});

test("Space lifts the camera in the air and cancels a glide", () => {
  const { camera, pose } = flyer(60, -20);
  const start = camera.position.y;
  pose.flyToViewpoint(VIEW);
  pose.press("Space");
  for (let i = 0; i < 60; i += 1) {
    pose.step(1 / 60);
  }
  expect(camera.position.y).toBeGreaterThan(start + 10);
  expect(camera.position.x).toBeCloseTo(0, 6);
});

test("live mode eases the view to the phone's aim; a drag ends it", () => {
  let ended = 0;
  const { pose } = rig({
    onFollowEnd: () => {
      ended += 1;
    },
  });
  pose.setFollowAim({ headingDeg: 350, pitchDeg: -20 });
  pose.step(1 / 60);
  // One frame in: part of the way, turned the short way (through north).
  const early = pose.getCameraState();
  expect(early.headingDeg).toBeLessThan(0);
  expect(early.headingDeg).toBeGreaterThan(-10);
  settle(pose);
  const s = pose.getCameraState();
  expect(((s.headingDeg % 360) + 360) % 360).toBeCloseTo(350, 3);
  expect(s.pitchDeg).toBeCloseTo(-20, 3);
  // A drag ends it: the aim no longer pulls the view back.
  drag(pose, 100, 0);
  expect(ended).toBe(1);
  const turned = pose.getCameraState().headingDeg;
  settle(pose);
  expect(pose.getCameraState().headingDeg).toBeCloseTo(turned, 6);
  // Ending twice reports once.
  drag(pose, 10, 0);
  expect(ended).toBe(1);
});

test("live mode walks the camera to each GPS fix, gliding near ones and jumping far ones", () => {
  let ended = 0;
  const { camera, pose, poses } = rig({
    onFollowEnd: () => {
      ended += 1;
    },
  });
  // 12 m east: a step — eased, not jumped.
  pose.setFollowPosition({ x: OFFSET.cx + 12, y: OFFSET.cy });
  expect(camera.position.x).toBeCloseTo(0, 10);
  pose.step(1 / 60);
  expect(camera.position.x).toBeGreaterThan(0);
  expect(camera.position.x).toBeLessThan(1);
  settle(pose);
  // Five seconds of a 1 s ease: within a few centimetres.
  expect(Math.abs(camera.position.x - 12)).toBeLessThan(0.1);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 3);
  // 500 m north: a jump — there at once, and reported like any teleport.
  const reported = poses.length;
  pose.setFollowPosition({ x: OFFSET.cx + 12, y: OFFSET.cy + 500 });
  expect(camera.position.z).toBeCloseTo(-500, 6);
  expect(poses.length).toBe(reported + 1);
  // The stick is the player's own walking: live mode ends.
  pose.setMoveInput(0, 1);
  expect(ended).toBe(1);
  pose.setMoveInput(0, 0);
  const { z } = camera.position;
  settle(pose);
  expect(camera.position.z).toBeCloseTo(z, 1);
});

test("a jump or a glide ends live mode: the GPS does not pull the camera back", () => {
  for (const jump of ["teleport", "viewpoint"] as const) {
    let ended = 0;
    const { camera, pose } = rig({
      onFollowEnd: () => {
        ended += 1;
      },
    });
    pose.setFollowPosition({ x: OFFSET.cx + 5, y: OFFSET.cy });
    pose.setFollowAim({ headingDeg: 0, pitchDeg: 0 });
    if (jump === "teleport") {
      pose.teleportTo(OFFSET.cx + 300, OFFSET.cy);
    } else {
      pose.flyToViewpoint(VIEW);
    }
    settle(pose);
    expect(ended).toBe(1);
    const there = jump === "teleport" ? 300 : VIEW.epsg.x - OFFSET.cx;
    expect(Math.abs(camera.position.x - there)).toBeLessThan(0.5);
  }
});

test("live mode and flying combine: the GPS moves the camera at its altitude, zooming higher keeps it live", () => {
  let ended = 0;
  const { camera, pose } = rig({
    onFollowEnd: () => {
      ended += 1;
    },
  });
  pose.setMovementMode("fly");
  settle(pose);
  const altitude = camera.position.y;
  expect(altitude).toBeGreaterThan(GROUND + 20);
  pose.setFollowAim({ headingDeg: 90, pitchDeg: -30 });
  pose.setFollowPosition({ x: OFFSET.cx + 500, y: OFFSET.cy });
  // A jump: there at once, and still up in the air.
  expect(camera.position.x).toBeCloseTo(500, 6);
  expect(camera.position.y).toBeCloseTo(altitude, 6);
  // The altitude is what live mode leaves to the player: straight up.
  pose.dolly(-0.3, { x: 0.4, y: 0.4 });
  pose.step(1 / 60);
  expect(ended).toBe(0);
  expect(camera.position.x).toBeCloseTo(500, 6);
  expect(camera.position.y).toBeGreaterThan(altitude);
  settle(pose);
  expect(pose.getMode()).toBe("fly");
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-30, 3);
  // So does the height slider, both ways, until it is let go.
  const zoomed = camera.position.y;
  pose.setClimbInput(1);
  settle(pose, 30);
  const climbed = camera.position.y;
  expect(climbed).toBeGreaterThan(zoomed + 1);
  pose.setClimbInput(-1);
  settle(pose, 60);
  expect(camera.position.y).toBeLessThan(climbed);
  pose.setClimbInput(0);
  settle(pose);
  const { y } = camera.position;
  settle(pose, 30);
  expect(camera.position.y).toBeCloseTo(y, 6);
  expect(camera.position.x).toBeCloseTo(500, 6);
  expect(ended).toBe(0);
});

/** A block between the spawn (world 0, 0) and VIEW (world 300, −200). */
const BLOCK = { x0: 130, x1: 170, z0: -120, z1: -80, roof: GROUND + 30 };
const inBlockXz = (x: number, z: number) =>
  x > BLOCK.x0 && x < BLOCK.x1 && z > BLOCK.z0 && z < BLOCK.z1;
const blockSolids = {
  roofAbove: (x: number, y: number, z: number) =>
    inBlockXz(x, z) && y < BLOCK.roof ? BLOCK.roof : null,
  topAt: (x: number, z: number) => (inBlockXz(x, z) ? BLOCK.roof : null),
};
/** The camera is inside the block, or below the ground. */
const buried = (p: { x: number; y: number; z: number }) =>
  (inBlockXz(p.x, p.z) && p.y < BLOCK.roof) || p.y < GROUND;
const BLOCK_EPSG = { x: OFFSET.cx + 150, y: OFFSET.cy + 100 };

test("a scenic glide climbs over a building on its way, never through it", () => {
  // A tower, taller than the glide's own bow (~43 m over this distance).
  const tower = GROUND + 80;
  const { camera, pose } = rig({
    solids: {
      roofAbove: (x, y, z) => (inBlockXz(x, z) && y < tower ? tower : null),
      topAt: (x, z) => (inBlockXz(x, z) ? tower : null),
    },
  });
  pose.flyToViewpoint(VIEW);
  let crossed = false;
  for (let i = 0; i < 300; i += 1) {
    pose.step(1 / 60);
    const { x, y, z } = camera.position;
    expect(inBlockXz(x, z) && y < tower).toBe(false);
    expect(y).toBeGreaterThanOrEqual(GROUND);
    crossed ||= inBlockXz(x, z);
  }
  expect(crossed).toBe(true);
  expect(camera.position.x).toBeCloseTo(300, 6);
});

test("a teleport (double tap, minimap) into a building stands beside it", () => {
  const { camera, pose } = rig({ solids: blockSolids });
  pose.teleportTo(BLOCK_EPSG.x, BLOCK_EPSG.y);
  expect(inBlockXz(camera.position.x, camera.position.z)).toBe(false);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  expect(pose.getMode()).toBe("walk");
});

test("a snapshot inside a building: on foot beside it, in the air over its roof", () => {
  const { camera, pose } = rig({ solids: blockSolids });
  const state = {
    pos: { x: 150, y: GROUND + 10, z: -100 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: 0,
    fov: 55,
  };
  pose.applyCameraState({ ...state, mode: "walk" });
  expect(inBlockXz(camera.position.x, camera.position.z)).toBe(false);
  pose.applyCameraState({ ...state, mode: "fly" });
  expect(camera.position.x).toBe(150);
  expect(camera.position.y).toBeGreaterThanOrEqual(BLOCK.roof);
  // Below the ground, too: lifted onto it.
  pose.applyCameraState({ ...state, mode: "fly", pos: { x: 0, y: 20, z: 0 } });
  expect(camera.position.y).toBeGreaterThanOrEqual(GROUND);
});

test("a GPS fix indoors (locate me, live mode) puts the walker at the door", () => {
  const { camera, pose } = rig({ solids: blockSolids });
  pose.placeAt({ ...VIEW, epsg: BLOCK_EPSG });
  expect(inBlockXz(camera.position.x, camera.position.z)).toBe(false);
  pose.teleportTo(OFFSET.cx, OFFSET.cy);
  pose.setFollowPosition(BLOCK_EPSG);
  for (let i = 0; i < 600; i += 1) {
    pose.step(1 / 60);
    expect(buried(camera.position)).toBe(false);
  }
});

test("a building landing around a still walker, or walking into one unhindered, sets them out", () => {
  // The block's tile lands later: nothing stands there yet.
  const tile: { solids?: CameraPoseOptions["solids"] } = {};
  const { camera, pose } = rig({
    solids: {
      roofAbove: (x, y, z) => tile.solids?.roofAbove(x, y, z) ?? null,
      topAt: (x, z) => tile.solids?.topAt(x, z) ?? null,
    },
  });
  pose.applyCameraState({
    mode: "walk",
    pos: { x: 150, y: GROUND + EYE_HEIGHT, z: -100 },
    epsg: { x: 0, y: 0 },
    headingDeg: 90,
    pitchDeg: 0,
    fov: 55,
  });
  tile.solids = blockSolids;
  pose.step(1 / 60);
  expect(buried(camera.position)).toBe(false);
  // Facing the block from the west and walking on: no collider here.
  pose.teleportTo(OFFSET.cx + 120, OFFSET.cy + 100);
  pose.press("KeyW");
  for (let i = 0; i < 120; i += 1) {
    pose.step(1 / 60);
    expect(buried(camera.position)).toBe(false);
  }
});

test("flying low over rising ground rises with it; with nowhere to stand, a walker hovers", () => {
  let ground = GROUND;
  const { camera, pose } = rig({ heightAt: () => ground });
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 2, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: 0,
    fov: 55,
  });
  ground = GROUND + 10;
  pose.step(1 / 60);
  expect(camera.position.y).toBeGreaterThanOrEqual(ground);

  const solid = rig({
    solids: {
      roofAbove: (_x, y) => (y < GROUND + 50 ? GROUND + 50 : null),
      topAt: () => GROUND + 50,
    },
  });
  expect(solid.pose.getMode()).toBe("fly");
  expect(solid.camera.position.y).toBeGreaterThanOrEqual(GROUND + 50);
});

test("before its tile lands a flight ends over the plate, or over the stop's measured ground", () => {
  const FLY = { ...VIEW, mode: "fly" as const, aboveGround: 40 };
  const coarse = rig({ heightAt: () => null, coarseHeightAt: () => 150 });
  coarse.pose.flyToViewpoint(FLY);
  settle(coarse.pose);
  expect(coarse.camera.position.y).toBeCloseTo(150 + 40, 6);
  const measured = rig({ heightAt: () => null, coarseHeightAt: () => 150 });
  measured.pose.flyToViewpoint(FLY, { ground: 160 });
  settle(measured.pose);
  expect(measured.camera.position.y).toBeCloseTo(160 + 40, 6);
  // neither: the lowest ground so far
  const bare = rig({ heightAt: () => null });
  bare.pose.flyToViewpoint(FLY);
  settle(bare.pose);
  expect(bare.camera.position.y).toBeCloseTo(GROUND - 20 + 40, 6);
});

test("a look about let go of during a landing does not swing on once it stands", () => {
  const { pose } = rig();
  pose.setMovementMode("fly");
  settle(pose);
  pose.setMovementMode("walk");
  pose.step(0.3);
  drag(pose, -200, 0, { ms: 100, stillMs: 0 });
  const { heading } = pose.getPose();
  settle(pose);
  expect(pose.getPose().heading).toBeCloseTo(heading, 6);
});

test("a hand that holds the city through a landing looks about from there", () => {
  const { camera, pose } = rig();
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 150, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: -60,
    fov: 55,
  });
  drag(pose, 40, 0, { stillMs: null });
  pose.setMovementMode("walk");
  settle(pose);
  const stood = camera.position.clone();
  const { heading } = pose.getPose();
  pose.drag({ x: 0.3, y: 0, dx: 80, dy: 0, ms: 100 });
  expect(camera.position.distanceTo(stood)).toBeLessThan(1e-6);
  expect(pose.getPose().heading).not.toBeCloseTo(heading, 3);
});

test("a hand that drags on while a glide begins takes the view from it", () => {
  const { camera, pose } = rig();
  pose.setMovementMode("fly");
  settle(pose);
  drag(pose, 40, 0, { stillMs: null });
  // a trip somewhere else: the drag stops it, as a new one would
  pose.travelTo({ x: 600, y: GROUND, z: 0 });
  pose.step(0.2);
  pose.drag({ x: 0.3, y: 0, dx: 80, dy: 0, ms: 100 });
  const stopped = camera.position.clone();
  settle(pose);
  expect(camera.position.distanceTo(stopped)).toBeLessThan(1e-6);
  // a landing goes on, and the look is the hand's
  pose.setMovementMode("walk");
  pose.step(0.2);
  pose.drag({ x: 0.6, y: 0, dx: 120, dy: 0, ms: 100 });
  const { heading } = pose.getPose();
  settle(pose);
  expect(camera.position.y).toBeCloseTo(GROUND + EYE_HEIGHT, 6);
  expect(pose.getPose().heading).toBeCloseTo(heading, 6);
});

test("zooming in with the hand on a front is kept when it drags on", () => {
  const { camera, pose } = rig({
    solids: {
      // a front 100 m ahead, seen level
      along: (o, d) => (d.z < 0 ? (o.z + 100) / -d.z : null),
      roofAbove: () => null,
      topAt: () => null,
    },
  });
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 30, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: 0,
    fov: 55,
  });
  drag(pose, 10, 0, { stillMs: null });
  pose.dolly(0.3, { x: 0, y: 0 });
  settle(pose, 60);
  const near = camera.position.z;
  expect(near).toBeLessThan(-5);
  pose.drag({ x: 0.04, y: 0, dx: 6, dy: 0, ms: 20 });
  expect(camera.position.z).toBeCloseTo(near, 6);
});

test("live over the city a pinch that turns a little stays live, a turn does not", () => {
  let ended = 0;
  const { pose } = rig({
    onFollowEnd: () => {
      ended += 1;
    },
  });
  pose.setMovementMode("fly");
  settle(pose);
  pose.setFollowPosition({ x: OFFSET.cx + 500, y: OFFSET.cy });
  pose.beginPair({ x: 0, y: 0 });
  for (let i = 0; i < 5; i += 1) {
    pose.pinch(-0.05, { x: 0, y: 0 });
    pose.orbitPair(0.02, 0);
  }
  expect(ended).toBe(0);
  for (let i = 0; i < 5; i += 1) {
    pose.orbitPair(0.1, 0);
  }
  expect(ended).toBe(1);
});

test("a journey's end is marked on its own journey only", () => {
  const { pose } = rig();
  pose.travelTo({ x: 60, y: GROUND, z: 0 });
  pose.step(0.1);
  expect(pose.goal()).not.toBeNull();
  pose.flyToViewpoint({
    epsg: { x: OFFSET.cx + 300, y: OFFSET.cy + 200 },
    aboveGround: 80,
    headingDeg: 0,
    pitchDeg: -30,
    fov: 55,
    mode: "fly",
  });
  pose.step(0.1);
  expect(pose.goal()).toBeNull();
});

test("from low over the street a tilt still leads up", () => {
  const { camera, pose } = rig();
  pose.applyCameraState({
    mode: "fly",
    pos: { x: 0, y: GROUND + 2, z: 0 },
    epsg: { x: 0, y: 0 },
    headingDeg: 0,
    pitchDeg: -5,
    fov: 55,
  });
  const low = camera.position.y;
  // (a hand's own steps, 2 px each: none of them clears the ground alone)
  drag(pose, 0, 20, { hand: "second" });
  expect(camera.position.y).toBeGreaterThan(low + 1);
  expect(pose.getCameraState().pitchDeg).toBeCloseTo(-10, 6);
});

test("with reduced motion a flight round a house ends in a still view", () => {
  const { pose } = rig({ calm: () => true });
  pose.flyToViewpoint(
    {
      epsg: { x: OFFSET.cx + 300, y: OFFSET.cy + 200 },
      aboveGround: 80,
      headingDeg: 0,
      pitchDeg: -30,
      fov: 55,
      mode: "fly",
    },
    { circle: { x: 300, y: GROUND, z: -300 } }
  );
  settle(pose);
  const there = pose.getCameraState();
  pose.step(1 / 60);
  expect(pose.getCameraState()).toEqual(there);
});
