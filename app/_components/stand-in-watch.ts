/**
 * Where the scene's stand-ins stand (ADR 0065, lib/city/stand-ins.ts): the
 * page names the places, this places them on the canvas with the camera
 * that draws the frame — the walker's or Modell's parallel one — once the
 * view has settled, and reports them. While the camera moves it reports
 * the last points as moving, once: the page hides them, and nothing is
 * projected or cast per frame. A place stands where its upper part is (a
 * quarter below its top) and only where a sight line from the eye reaches
 * it past the buildings whose BVH is built; a place whose ground is not
 * loaded yet waits for the stream to bring it, one under a HUD panel
 * for the panel to go.
 */
import { Vector3 } from "three/webgpu";
import type { Camera } from "three/webgpu";
import { epsgToWorld, worldToEpsg } from "@/lib/city/frames";
import type { RecenterOffset } from "@/lib/city/frames";
import {
  chooseStandIns,
  onCanvas,
  placesKey,
  sameStandIns,
  STAND_IN_DEFAULT_H,
  STAND_IN_DEFAULT_R,
  STAND_IN_REACH_M,
} from "@/lib/city/stand-ins";
import type {
  StandInPlace,
  StandInPoint,
  StandInView,
} from "@/lib/city/stand-ins";

/** How far below its top a stand-in stands, as a share of the height. */
const ANCHOR_BELOW_TOP = 0.25;
/** Ticks between two placings a stream or a BVH asks of a still view:
 *  a loading phone casts its sight lines twice a second, not ten times. */
const DIRTY_TICKS = 5;

/** Whether a camera draws in parallel (Modell): it stands far back from
 *  what it shows, so reach and sight lines start at the place. */
const isParallel = (camera: Camera) =>
  (camera as Camera & { isOrthographicCamera?: boolean })
    .isOrthographicCamera === true;

export interface StandInWatchDeps {
  /** the camera the frame draws with */
  camera: () => Camera;
  offset: RecenterOffset;
  /** the ground at a point of the site (m a.s.l.), null where not loaded */
  heightAt: (x: number, y: number) => number | null;
  /** the first building a sight line meets between two scene points, or
   *  null: of the tiles whose BVH is built only (never builds one) */
  blocked: (from: Vector3, to: Vector3) => Vector3 | null;
  /** the HUD's panels over the canvas (NDC [x0, y0, x1, y1]): a place
   *  under one is not reachable to the eye, nor its focus ring */
  covers: () => readonly (readonly [number, number, number, number])[];
  report: (view: StandInView) => void;
}

export interface StandInWatch {
  /** the places to stand in for; the same list again changes nothing */
  setPlaces: (places: readonly StandInPlace[]) => void;
  /** something the points depend on changed (the stream, the canvas) */
  invalidate: () => void;
  /** the 10 Hz tick: `moving`, a glide or Modell's move is under way */
  tick: (moving: boolean) => void;
}

/** The camera's matrices, flat: unchanged between two ticks, it stands. */
function cameraSignature(camera: Camera, into: Float64Array): void {
  into.set(camera.matrixWorld.elements, 0);
  into.set(camera.projectionMatrix.elements, 16);
}

function sameSignature(a: Float64Array, b: Float64Array): boolean {
  for (let i = 0; i < a.length; i += 1) {
    if (!(Math.abs(a[i] - b[i]) <= 1e-6)) {
      return false;
    }
  }
  return true;
}

export function createStandInWatch(deps: StandInWatchDeps): StandInWatch {
  let places: readonly StandInPlace[] = [];
  let said = "";
  let dirty = true;
  let lastView: StandInView | null = null;
  const lastTick = new Float64Array(32).fill(Number.NaN);
  const placed = new Float64Array(32).fill(Number.NaN);
  const now = new Float64Array(32);
  const at = new Vector3();
  const eye = new Vector3();
  const eyeNear = new Vector3();
  let sincePlaced = 0;
  const inCamera = new Vector3();

  const report = (view: StandInView) => {
    if (sameStandIns(lastView, view)) {
      return;
    }
    lastView = view;
    deps.report(view);
  };

  /** One place on the canvas, or null where it is not to be seen. */
  const pointOf = (
    camera: Camera,
    place: StandInPlace
  ): StandInPoint | null => {
    const ground = place.z ?? deps.heightAt(place.x, place.y);
    if (ground === null) {
      return null;
    }
    const h = place.h ?? STAND_IN_DEFAULT_H;
    const w = epsgToWorld(place.x, place.y, deps.offset);
    at.set(w.x, ground + h * (1 - ANCHOR_BELOW_TOP), w.z);
    inCamera.copy(at).applyMatrix4(camera.matrixWorldInverse);
    const parallel = isParallel(camera);
    // Modell's eye stands kilometres back: its sight line starts within
    // reach of the place, on the ray to the eye
    const from = parallel
      ? eyeNear.copy(eye).sub(at).setLength(STAND_IN_REACH_M).add(at)
      : eye;
    const d = parallel ? -inCamera.z : eye.distanceTo(at);
    if ((!parallel && d > STAND_IN_REACH_M) || inCamera.z >= 0) {
      return null;
    }
    const ndc = inCamera.copy(at).project(camera);
    const u = (ndc.x + 1) / 2;
    const v = (1 - ndc.y) / 2;
    const covered = deps
      .covers()
      .some(
        ([x0, y0, x1, y1]) =>
          ndc.x >= x0 && ndc.x <= x1 && ndc.y >= y0 && ndc.y <= y1
      );
    if (!onCanvas(u, v) || covered) {
      return null;
    }
    const hit = deps.blocked(from, at);
    if (hit) {
      const e = worldToEpsg(hit.x, hit.z, deps.offset);
      const r = place.r ?? STAND_IN_DEFAULT_R;
      if (Math.hypot(e.x - place.x, e.y - place.y) > r) {
        return null;
      }
    }
    return { key: place.key, kind: place.kind, label: place.label, u, v, d };
  };

  const place = (camera: Camera) => {
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    const points: StandInPoint[] = [];
    for (const p of places) {
      const point = pointOf(camera, p);
      if (point) {
        points.push(point);
      }
    }
    report({ moving: false, points: chooseStandIns(points) });
  };

  return {
    setPlaces: (next) => {
      const key = placesKey(next);
      if (key !== said) {
        said = key;
        places = [...next];
        dirty = true;
        // new places are placed at once, not after a stream's wait
        sincePlaced = DIRTY_TICKS;
      }
    },
    invalidate: () => {
      dirty = true;
    },
    tick: (moving) => {
      if (places.length === 0) {
        if (lastView && lastView.points.length > 0) {
          report({ moving: false, points: [] });
        }
        return;
      }
      const camera = deps.camera();
      cameraSignature(camera, now);
      const still = !moving && sameSignature(now, lastTick);
      lastTick.set(now);
      if (!still) {
        if (lastView && !lastView.moving) {
          report({ ...lastView, moving: true });
        }
        return;
      }
      sincePlaced += 1;
      const moved = !sameSignature(now, placed) || lastView?.moving === true;
      if (moved || (dirty && sincePlaced >= DIRTY_TICKS)) {
        dirty = false;
        sincePlaced = 0;
        placed.set(now);
        place(camera);
      }
    },
  };
}
