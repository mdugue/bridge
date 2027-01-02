import { describe, expect, test } from "bun:test";
import { finished } from "./build-steps";
import { LEAST_SUN_DEG, STEP_MINUTES } from "./design-figures";
import { buildingSun, facadePoints, shadowAt, sunSteps } from "./design-shade";
import type { ChangeReach, SunBlockers, SunStep } from "./design-shade";
import type { SitePoint } from "./ask-view";
import type { Ring } from "./design-measure";

const DRESDEN = [51.05, 13.74] as const;
const SPRING = "2027-03-21";

const square = (x0: number, y0: number, x1: number, y1: number): Ring => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** Whether the ray from `p` toward the sun meets an upright box. */
const meets =
  (x0: number, y0: number, x1: number, y1: number, h: number) =>
  (p: SitePoint, s: SunStep): boolean => {
    let near = 0;
    let far = Infinity;
    for (const [o, d, lo, hi] of [
      [p.x, s.east, x0, x1],
      [p.y, s.north, y0, y1],
      [p.z, s.up, 0, h],
    ]) {
      const a = (lo - o) / d;
      const b = (hi - o) / d;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    return near < far;
  };
const never = () => false;
/** So many sun positions in hours. */
const hours = (n: number) => (n * STEP_MINUTES) / 60;

describe("the day's sun", () => {
  test("on 21 March it counts from about 7:30 to 17:10 in Dresden", () => {
    const steps = sunSteps(SPRING, ...DRESDEN);
    expect(steps[0].minutes).toBeGreaterThan(7 * 60);
    expect(steps[0].minutes).toBeLessThan(8 * 60);
    const last = steps.at(-1)?.minutes ?? 0;
    expect(last).toBeGreaterThan(16.5 * 60);
    expect(last).toBeLessThan(17.5 * 60);
    const least = Math.sin((LEAST_SUN_DEG * Math.PI) / 180);
    expect(Math.min(...steps.map((s) => s.up))).toBeGreaterThanOrEqual(least);
  });
});

describe("a shadow on level ground", () => {
  test("is the height over the sun's tangent, away from the sun", () => {
    // noon on 21 March: the sun stands at 90° − 51.05° and a little
    const s = shadowAt(30, SPRING, 12 * 60 + 12, ...DRESDEN);
    if (!s) {
      throw new Error("no sun");
    }
    expect(s.sun).toBeCloseTo(39.3, 0);
    expect(s.length).toBeCloseTo(30 / Math.tan((s.sun * Math.PI) / 180), 6);
    expect(Math.min(s.toward, 360 - s.toward)).toBeLessThan(3);
  });

  test("none at night", () => {
    expect(shadowAt(30, SPRING, 23 * 60, ...DRESDEN)).toBeNull();
  });
});

describe("points over the facades", () => {
  test("stand before the walls, whichever way the outline runs", () => {
    const ring = square(0, 0, 30, 12);
    for (const r of [ring, ring.toReversed()]) {
      const points = facadePoints([r], 100, 9);
      expect(points).toHaveLength(28 * 3);
      for (const p of points) {
        const inside = p.x > 0 && p.x < 30 && p.y > 0 && p.y < 12;
        expect(inside).toBe(false);
      }
      expect(points.reduce((sum, p) => sum + p.area, 0)).toBeCloseTo(84 * 9, 6);
      expect(new Set(points.map((p) => p.z))).toEqual(
        new Set([101.5, 104.5, 107.5])
      );
    }
  });

  test("a courtyard's walls look into it", () => {
    const points = facadePoints(
      [square(0, 0, 40, 40), square(10, 10, 30, 30)],
      0,
      3
    );
    const yard = points.filter(
      (p) => p.x > 5 && p.x < 35 && p.y > 5 && p.y < 35
    );
    expect(yard.length).toBeGreaterThan(20);
    for (const p of yard) {
      expect(p.x > 10 && p.x < 30 && p.y > 10 && p.y <= 30).toBe(true);
    }
  });
});

describe("what a design takes of a neighbour's sun", () => {
  const steps = sunSteps(SPRING, ...DRESDEN);
  // a neighbour 30 m wide whose south wall (y = 0) is looked at
  const south = facadePoints([square(-15, 0, 15, 12)], 0, 9).filter(
    (p) => p.ny < -0.9
  );
  const facing = steps.filter((s) => s.north < 0).length;
  const reach: ChangeReach = { x: 0, y: -30, r: 30, top: 40 };
  const sun = (blocked: Partial<SunBlockers>, r = reach) =>
    finished(
      buildingSun(south, steps, r, {
        city: never,
        design: never,
        replaced: never,
        ...blocked,
      })
    );

  test("the hours today are the sun before the wall", () => {
    const wall = meets(-60, -31, 60, -30, 400);
    const got = sun({ design: wall }, { ...reach, r: 80, top: 400 });
    expect(got?.today).toBeCloseTo(hours(facing), 6);
  });

  test("a tower to the south takes its hours round noon", () => {
    const tower = meets(-10, -40, 10, -20, 40);
    const got = sun({ design: tower });
    if (!got) {
      throw new Error("no change");
    }
    // counted by hand at the hardest hit point: the steps the tower stands
    // before the sun in
    const worst = Math.max(
      ...south.map(
        (p) => steps.filter((s) => s.north < 0 && tower(p, s)).length
      )
    );
    expect(got.today - got.withDesign).toBeCloseTo(hours(worst), 6);
    expect(got.lostArea).toBeGreaterThan(0);
    expect(got.gainedArea).toBe(0);
    expect(got.darkest).toBeGreaterThan(11 * 60);
    expect(got.darkest).toBeLessThan(13.5 * 60);
  });

  test("where the city shades already it takes nothing", () => {
    const tower = meets(-10, -40, 10, -20, 40);
    expect(sun({ design: tower, city: tower })).toBeNull();
  });

  test("a building it stands in for gives its sun back", () => {
    const tower = meets(-10, -40, 10, -20, 40);
    const low = meets(-10, -40, 10, -20, 12);
    // the same body: nothing changes
    expect(sun({ design: tower, replaced: tower })).toBeNull();
    const got = sun({ design: low, replaced: tower });
    expect(got?.lostArea).toBe(0);
    expect(got?.gainedArea).toBeGreaterThan(0);
    expect((got?.withDesign ?? 0) - (got?.today ?? 0)).toBeGreaterThan(1);
  });

  test("what its reach misses is not asked", () => {
    let asked = 0;
    const count = () => {
      asked += 1;
      return true;
    };
    // a design north of the neighbour: no sun comes from there
    expect(
      sun({ design: count, replaced: count }, { x: 0, y: 60, r: 20, top: 40 })
    ).toBeNull();
    expect(asked).toBe(0);
  });
});
