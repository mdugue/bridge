import { expect, test } from "bun:test";
import { OrthographicCamera, PerspectiveCamera, Vector3 } from "three/webgpu";
import type { StandInPlace, StandInView } from "@/lib/city/stand-ins";
import { createStandInWatch } from "./stand-in-watch";

/** A walker at the origin, 10 m up, looking north (the scene's −z). */
function setup(
  blocked: (from: Vector3, to: Vector3) => Vector3 | null = () => null,
  covers: [number, number, number, number][] = []
) {
  const camera = new PerspectiveCamera(60, 16 / 9, 1, 5000);
  camera.position.set(0, 10, 0);
  camera.lookAt(0, 10, -100);
  camera.updateMatrixWorld();
  const reports: StandInView[] = [];
  const watch = createStandInWatch({
    camera: () => camera,
    offset: { cx: 0, cy: 0 },
    heightAt: (_x, y) => (y > 3000 ? null : 0),
    blocked,
    covers: () => covers,
    report: (view) => {
      reports.push(view);
    },
  });
  return { camera, reports, watch };
}

const place = (key: string, x: number, y: number, h = 12): StandInPlace => ({
  key,
  kind: "landmark",
  label: key,
  x,
  y,
  h,
});

/** Two ticks on a still camera: the view has settled. */
const settle = (watch: ReturnType<typeof setup>["watch"]) => {
  watch.tick(false);
  watch.tick(false);
};

test("a place ahead stands on the canvas; one behind, beside or out of reach does not", () => {
  const { reports, watch } = setup();
  watch.setPlaces([
    place("ahead", 0, 200),
    place("behind", 0, -200),
    place("beside", 2000, 10),
    place("far", 0, 2900),
    place("unloaded", 0, 3500),
  ]);
  settle(watch);
  const last = reports.at(-1);
  expect(last?.moving).toBe(false);
  expect(last?.points.map((p) => p.key)).toEqual(["ahead"]);
  const [ahead] = last?.points ?? [];
  expect(ahead.u).toBeCloseTo(0.5, 5);
  // a quarter below its 12 m top is 9 m up, just under the eye at 10 m
  expect(ahead.v).toBeGreaterThan(0.5);
  expect(ahead.d).toBeCloseTo(200, 0);
});

test("a place a building hides stays off; its own walls do not hide it", () => {
  const near = setup((_from, to) => new Vector3(to.x, to.y, to.z + 10));
  near.watch.setPlaces([place("own wall", 0, 200)]);
  settle(near.watch);
  expect(near.reports.at(-1)?.points).toHaveLength(1);

  const hidden = setup(() => new Vector3(0, 9, -100));
  hidden.watch.setPlaces([place("behind a house", 0, 200)]);
  settle(hidden.watch);
  expect(hidden.reports.at(-1)?.points ?? []).toHaveLength(0);
});

test("a place under a HUD panel is left out until the panel goes", () => {
  const covers: [number, number, number, number][] = [[-0.5, -1, 0.5, 1]];
  const { reports, watch } = setup(() => null, covers);
  watch.setPlaces([place("ahead", 0, 200)]);
  settle(watch);
  expect(reports.at(-1)?.points ?? []).toHaveLength(0);
  covers.length = 0;
  watch.invalidate();
  // a still view looks again within half a second, not every tick
  watch.tick(false);
  expect(reports.at(-1)?.points ?? []).toHaveLength(0);
  for (let i = 0; i < 4; i += 1) {
    watch.tick(false);
  }
  expect(reports.at(-1)?.points).toHaveLength(1);
});

test("nothing is placed until the camera has stood for a tick", () => {
  const { reports, watch } = setup();
  watch.setPlaces([place("ahead", 0, 200)]);
  watch.tick(false);
  expect(reports).toHaveLength(0);
  watch.tick(false);
  expect(reports).toHaveLength(1);
});

test("a move is reported once, the last points kept; the new still view places again", () => {
  const { camera, reports, watch } = setup();
  watch.setPlaces([place("ahead", 0, 200)]);
  settle(watch);
  camera.position.x = 5;
  camera.updateMatrixWorld();
  watch.tick(false);
  camera.position.x = 6;
  camera.updateMatrixWorld();
  watch.tick(false);
  expect(reports.map((r) => r.moving)).toEqual([false, true]);
  expect(reports[1].points.map((p) => p.key)).toEqual(["ahead"]);
  watch.tick(false);
  expect(reports.at(-1)?.moving).toBe(false);
  expect(reports.at(-1)?.points[0].u).toBeLessThan(0.5);
});

test("a glide under way holds the points as moving", () => {
  const { reports, watch } = setup();
  watch.setPlaces([place("ahead", 0, 200)]);
  settle(watch);
  watch.tick(true);
  watch.tick(true);
  expect(reports.map((r) => r.moving)).toEqual([false, true]);
});

test("Modell's parallel camera, kilometres back, still shows what is under it", () => {
  const camera = new OrthographicCamera(-500, 500, 300, -300, 1, 40_000);
  camera.position.set(0, 20_000, 0.01);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const reports: StandInView[] = [];
  const froms: Vector3[] = [];
  const watch = createStandInWatch({
    camera: () => camera,
    offset: { cx: 0, cy: 0 },
    heightAt: () => 0,
    blocked: (from) => {
      froms.push(from.clone());
      return null;
    },
    covers: () => [],
    report: (view) => {
      reports.push(view);
    },
  });
  watch.setPlaces([place("below", 100, 50)]);
  settle(watch);
  expect(reports.at(-1)?.points.map((p) => p.key)).toEqual(["below"]);
  // the sight line starts within reach, not at the far eye
  expect(froms[0].y).toBeLessThan(3000);
});

test("no places: the last points go", () => {
  const { reports, watch } = setup();
  watch.setPlaces([place("ahead", 0, 200)]);
  settle(watch);
  watch.setPlaces([]);
  watch.tick(false);
  expect(reports.at(-1)).toEqual({ moving: false, points: [] });
});

test("a design's handle says how the screen's axes lie on the ground there", () => {
  const camera = new OrthographicCamera(-500, 500, 300, -300, 1, 40_000);
  camera.position.set(0, 20_000, 0.01);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const reports: StandInView[] = [];
  const watch = createStandInWatch({
    camera: () => camera,
    offset: { cx: 0, cy: 0 },
    heightAt: () => 0,
    blocked: () => null,
    covers: () => [],
    report: (view) => {
      reports.push(view);
    },
  });
  watch.setPlaces([
    { ...place("design", 100, 50), kind: "design" },
    place("church", -100, 50),
  ]);
  settle(watch);
  const [design, church] = reports.at(-1)?.points ?? [];
  // north up, a canvas height of 600 m: right is east, down is south
  expect(design.ground?.right[0]).toBeCloseTo(600, 0);
  expect(design.ground?.right[1]).toBeCloseTo(0, 0);
  expect(design.ground?.down[0]).toBeCloseTo(0, 0);
  expect(design.ground?.down[1]).toBeCloseTo(-600, 0);
  expect(church.ground).toBeUndefined();
});

test("seen from a walker's eye, a drag down the screen covers more ground than one across", () => {
  const { reports, watch } = setup();
  watch.setPlaces([{ ...place("design", 0, 100, 0), kind: "design" }]);
  settle(watch);
  const ground = reports.at(-1)?.points[0].ground;
  expect(ground?.right[0]).toBeGreaterThan(0);
  // down the screen is towards the eye: south
  expect(ground?.down[1]).toBeLessThan(0);
  expect(Math.abs(ground?.down[1] ?? 0)).toBeGreaterThan(ground?.right[0] ?? 0);
});
