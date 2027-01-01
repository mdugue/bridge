import { describe, expect, test } from "bun:test";
import { finePlan } from "./design-cover";
import { gapTo, gapToPoint, planEdge, planExtent } from "./design-measure";
import type { Ring } from "./design-measure";
import { NORM_BODIES, normMesh } from "./design-norm";
import type { NormBody } from "./design-norm";

/** Where the bodies stand (Dresden's Altmarkt, UTM 33). */
const AT = { east: 411_500, north: 5_655_900, base: 113, rotation: 0 };

const planOf = (body: NormBody, rotation = 0) => {
  const { positions, index } = normMesh(body);
  const plan = finePlan(positions, index, { ...AT, rotation });
  if (!plan) {
    throw new Error("no plan");
  }
  return plan;
};
const body = (file: string) => {
  const found = NORM_BODIES.find((b) => b.file === file);
  if (!found) {
    throw new Error(file);
  }
  return found;
};
const square = (x0: number, y0: number, x1: number, y1: number): Ring =>
  (
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as const
  ).map(([x, y]) => [AT.east + x, AT.north + y] as const);

/** How far an area may be off (a share of it): its cells' doing. Lengths
 *  are the corners' own. */
const OFF_AREA = 0.01;

describe("the norm bodies, measured", () => {
  for (const b of NORM_BODIES) {
    for (const rotation of [0, 17, 90]) {
      test(`${b.title} at ${rotation}°`, () => {
        const extent = planExtent(planOf(b, rotation));
        expect(Math.abs((extent.area ?? 0) / b.soll.area - 1)).toBeLessThan(
          OFF_AREA
        );
        expect(extent.length).toBeCloseTo(b.soll.length, 2);
        expect(extent.width).toBeCloseTo(b.soll.width, 2);
        expect(extent.x).toBeCloseTo(AT.east, 2);
        expect(extent.y).toBeCloseTo(AT.north, 2);
      });
    }
  }

  test("the meshes are closed and wound outward: their volumes", () => {
    for (const b of NORM_BODIES) {
      const { positions, index } = normMesh(b);
      let six = 0;
      for (let i = 0; i < index.length; i += 3) {
        const [p, q, r] = [0, 1, 2].map((k) =>
          positions.subarray(index[i + k] * 3, index[i + k] * 3 + 3)
        );
        six +=
          p[0] * (q[1] * r[2] - q[2] * r[1]) -
          p[1] * (q[0] * r[2] - q[2] * r[0]) +
          p[2] * (q[0] * r[1] - q[1] * r[0]);
      }
      const volume = b.boxes.reduce((v, x) => v + x.w * x.d * x.h, 0);
      expect(six / 6).toBeCloseTo(volume, 1);
    }
  });
});

describe("distances", () => {
  test("walls alone have gaps, and no area", () => {
    const { positions, index } = normMesh(body("normquader"));
    const upright = [...index].filter((_, i) => {
      const t = i - (i % 3);
      const ys = [0, 1, 2].map((k) => positions[index[t + k] * 3 + 1]);
      return Math.max(...ys) > Math.min(...ys);
    });
    expect(upright.length).toBeLessThan(index.length);
    const plan = finePlan(positions, upright, AT);
    if (!plan) {
      throw new Error("no plan");
    }
    expect(planExtent(plan)).toMatchObject({ area: null });
    expect(planExtent(plan).length).toBeCloseTo(20, 2);
    const edge = planEdge(plan);
    // (a wall marks the whole cell it stands in)
    const gap = gapTo(edge, [square(22, -3, 30, 3)]);
    expect(Math.abs(gap - 12)).toBeLessThan(0.06);
  });

  test("from the plan's edge to a footprint, over the ground", () => {
    const edge = planEdge(planOf(body("normquader")));
    // 12 m east of its east wall; the corner 9 and 12 m off
    expect(gapTo(edge, [square(22, -3, 30, 3)])).toBeCloseTo(12, 1);
    expect(gapTo(edge, [square(19, 17, 30, 30)])).toBeCloseTo(15, 1);
    expect(gapToPoint(edge, AT.east, AT.north + 25)).toBeCloseTo(20, 1);
  });

  test("turned, the turned wall is what counts", () => {
    const edge = planEdge(planOf(body("normquader"), 90));
    // 20 m north–south now: its north wall stands 10 m from the middle
    expect(gapTo(edge, [square(-3, 16, 3, 20)])).toBeCloseTo(6, 1);
  });

  test("touching, overlapping or standing round it is none", () => {
    const edge = planEdge(planOf(body("normquader")));
    expect(gapTo(edge, [square(5, 0, 30, 30)])).toBe(0);
    expect(gapTo(edge, [square(-40, -40, 40, 40)])).toBe(0);
    expect(gapTo(edge, [square(-2, -2, 2, 2)])).toBe(0);
  });
});
