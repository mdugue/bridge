/**
 * The ring where a journey ends (ADR 0071): laid on the ground at the
 * spot a double click, a landing or the map flies to, for as long as the
 * flight lasts. It comes with the journey and goes with it; nothing of it
 * follows the pointer.
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  Uint16BufferAttribute,
} from "three/webgpu";
import { float, smoothstep, uniform, uv, vec3, vec4 } from "three/tsl";
import { clamp } from "@/lib/city/math";
import type { Xyz } from "@/lib/city/pose";
import { dataMarkAlpha, dataMarkColour } from "./glass";

const SEGMENTS = 48;
/** Its radius: a share of the way there, so it reads from where the
 *  journey starts, between a step and a small square. */
const RADIUS_SHARE = 0.02;
const RADIUS_MIN = 0.7;
const RADIUS_MAX = 9;
/** How broad the band is, a share of the radius. */
const BAND = 0.22;
/** Over the ground (m), and with the distance: the drawn ground is a mesh
 *  a hand's breadth off the measured one, and seen at a low angle from far
 *  off that hides a flat ring. */
const LIFT_M = 0.1;
const LIFT_SHARE = 0.007;
const STRENGTH = 0.8;
/** s, in and out. */
const FADE_S = 0.25;

export interface GoalRing {
  mesh: Mesh;
  /** each frame, `dt` s on: the journey's end (its x and z), or null; the
   *  eye it is seen from. True while it fades and wants frames. */
  update: (goal: Xyz | null, eye: Xyz, dt: number) => boolean;
  dispose: () => void;
}

export function createGoalRing(
  /** ground elevation (world y) at world (x, z) */
  groundAt: (x: number, z: number) => number
): GoalRing {
  const geometry = new BufferGeometry();
  const position = new Float32BufferAttribute(2 * SEGMENTS * 3, 3);
  const across: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < SEGMENTS; i += 1) {
    const [a, b] = [2 * i, 2 * ((i + 1) % SEGMENTS)];
    across.push(0, 0, 1, 0);
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", new Float32BufferAttribute(across, 2));
  geometry.setIndex(new Uint16BufferAttribute(index, 1));

  const share = uniform(0);
  const material = new MeshBasicNodeMaterial({
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: DoubleSide,
    transparent: true,
  });
  material.name = "goal-ring";
  // soft at both edges; under a picture style one dark line
  const u = uv().x;
  const band = smoothstep(0, 0.3, u).mul(float(1).sub(smoothstep(0.7, 1, u)));
  const white = vec3(1);
  material.colorNode = vec4(
    dataMarkColour({
      backdrop: false,
      edge: float(1),
      glass: white,
      light: float(0),
      scale: float(0),
      tint: white,
    }),
    dataMarkAlpha(band.mul(share).mul(STRENGTH))
  );
  material.userData.paperOwn = true;

  const mesh = new Mesh(geometry, material);
  mesh.name = "goal-ring";
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.visible = false;

  let laid: Xyz | null = null;
  /** m from the eye to the end when the journey began: its size */
  let far = 0;
  /** the ground under its middle as it was laid */
  let level = 0;
  const lay = (at: Xyz) => {
    level = groundAt(at.x, at.z);
    const radius = clamp(far * RADIUS_SHARE, RADIUS_MIN, RADIUS_MAX);
    const lift = LIFT_M + far * LIFT_SHARE;
    for (let i = 0; i < SEGMENTS; i += 1) {
      const turn = (i / SEGMENTS) * Math.PI * 2;
      for (const [k, r] of [radius * (1 - BAND), radius].entries()) {
        const x = at.x + Math.cos(turn) * r;
        const z = at.z + Math.sin(turn) * r;
        position.setXYZ(2 * i + k, x, groundAt(x, z) + lift, z);
      }
    }
    position.needsUpdate = true;
  };

  return {
    mesh,
    update: (goal, eye, dt) => {
      if (goal && goal !== laid) {
        laid = goal;
        share.value = 0;
        far = Math.hypot(goal.x - eye.x, goal.y - eye.y, goal.z - eye.z);
        lay(goal);
      } else if (goal && groundAt(goal.x, goal.z) !== level) {
        // its tile's terrain has landed on the way
        lay(goal);
      }
      const to = goal ? 1 : 0;
      if (share.value === to) {
        mesh.visible = goal !== null;
        laid = goal;
        return false;
      }
      const step = dt / FADE_S;
      share.value = goal
        ? Math.min(1, share.value + step)
        : Math.max(0, share.value - step);
      mesh.visible = share.value > 0;
      return true;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
