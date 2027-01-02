import { describe, expect, test } from "bun:test";
import { yawOfBearing } from "./furniture";
import {
  basinLevels,
  FINISH,
  figureShare,
  fountainsRun,
  insideRing,
  jetHeight,
  jetPlaces,
  MARKER_SHAPE,
  MATERIAL_TONE,
  markerPieces,
  markerTones,
  measuredMarker,
  monumentMarker,
  onRelief,
  openRing,
  partFinish,
  pedestalCourses,
  POINT_BASIN_R,
  pointBasinRadius,
  reliefSurface,
  ringArea,
  ringCentre,
  smallBasin,
  yawOf,
} from "./monuments";
import type { Point2 } from "./polyline";

const square = (s: number): Point2[] => [
  [0, 0],
  [s, 0],
  [s, s],
  [0, s],
  [0, 0],
];

test("a basin on a slope is footed below the low side, rimmed above the high one", () => {
  const levels = basinLevels([110, 111, 110.4], "basin");
  expect(levels?.base).toBeCloseTo(109.7);
  expect(levels?.rim).toBeCloseTo(111.35);
  expect(levels?.water).toBeCloseTo(111.27);
});

test("a splash pad has no rim: the water is the paving", () => {
  const levels = basinLevels([100], "splash");
  expect(levels?.rim).toBe(levels?.water);
  expect(levels?.water).toBeCloseTo(100.03);
});

test("no ground under a basin means no basin", () => {
  expect(basinLevels([], "basin")).toBeNull();
  expect(basinLevels([Number.NaN], "pool")).toBeNull();
});

test("jets grow with the basin, clamped; pools have none", () => {
  expect(jetHeight(1, "basin")).toBe(1.2);
  expect(jetHeight(100, "basin")).toBeCloseTo(3);
  expect(jetHeight(10_000, "basin")).toBe(4.5);
  expect(jetHeight(100, "pool")).toBe(0);
  expect(jetHeight(100, "splash")).toBe(1);
});

test("ring helpers: area, centre, closing vertex, inside", () => {
  expect(ringArea(square(4))).toBe(16);
  expect(ringArea(openRing(square(4)))).toBe(16);
  expect(openRing(square(4))).toHaveLength(4);
  expect(ringCentre(square(4))).toEqual([2, 2]);
  expect(insideRing([1, 1], square(4))).toBe(true);
  expect(insideRing([5, 1], square(4))).toBe(false);
});

test("a figure gets four jets round it, only those on the water", () => {
  expect(jetPlaces([0, 0], 50, false, null)).toEqual([[0, 0]]);
  const wide = square(20).map(([x, y]) => [x - 10, y - 10] as Point2);
  expect(jetPlaces([0, 0], 400, true, wide)).toHaveLength(4);
  // A strip 2 m wide: the diagonal jets fall off it.
  const strip: Point2[] = [
    [-20, -1],
    [20, -1],
    [20, 1],
    [-20, 1],
  ];
  expect(jetPlaces([0, 0], 80, true, strip)).toHaveLength(0);
});

test("monuments a metre apart face different ways, each in range", () => {
  const a = yawOf(412_117.9, 5_657_577.5);
  expect(yawOf(412_118.9, 5_657_577.5)).not.toBeCloseTo(a, 2);
  expect(yawOf(412_117.9, 5_657_578.5)).not.toBeCloseTo(a, 2);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(a).toBeLessThan(Math.PI * 2);
});

test("a relief is smoothed into one form that settles into the ground", () => {
  // A 2 × 2 m block 4 m tall, padded by one empty cell (as the bake writes).
  const dm = [0, 0, 0, 0, 0, 40, 40, 0, 0, 40, 40, 0, 0, 0, 0, 0];
  const s = reliefSurface({ cols: 4, rows: 4, west: 100, north: 200, dm });
  expect(s.cols).toBe(17);
  expect(s.rows).toBe(17);
  expect(s.step).toBe(0.25);
  const at = (row: number, col: number) => s.heights[row * s.cols + col];
  // Softened, not taller than measured, and highest in the middle.
  expect(at(8, 8)).toBeLessThanOrEqual(4);
  expect(at(8, 8)).toBeGreaterThan(3);
  expect(at(8, 8)).toBeGreaterThan(at(8, 5));
  // The fringe sinks under the paving rather than lying on it.
  expect(at(0, 0)).toBeLessThan(0);
  expect(at(16, 16)).toBeLessThan(0);
  // Symmetric input, symmetric form.
  expect(at(4, 8)).toBeCloseTo(at(12, 8));
});

test("a point on a measured relief cell is on it; its padding is not", () => {
  const dm = [0, 0, 0, 0, 50, 0, 0, 0, 0];
  const relief = { cols: 3, rows: 3, west: 100, north: 200, dm };
  expect(onRelief([relief], 101.5, 198.5)).toBe(true);
  expect(onRelief([relief], 100.5, 199.5)).toBe(false);
  expect(onRelief([relief], 90, 190)).toBe(false);
});

test("a typed monument is its form's parts, scaled whole to a tagged height", () => {
  const statue = markerPieces("statue", "statue");
  expect(statue.map((p) => p.solid)).toEqual(["block", "pillar"]);
  // the figure stands on its pedestal
  expect(statue[1].lift).toBe(statue[0].height);
  const obelisk = markerPieces("column", "obelisk", 12);
  const top = Math.max(...obelisk.map((p) => p.lift + p.height));
  expect(top).toBeCloseTo(12);
  expect(obelisk[1].width).toBeGreaterThan(
    markerPieces("column", "obelisk")[1].width
  );
  // a height far off the form's is clamped, not obeyed
  const tiny = markerPieces("statue", "statue", 0.1);
  expect(Math.max(...tiny.map((p) => p.lift + p.height))).toBeGreaterThan(1);
});

const sculpture = (material?: string, height?: number) =>
  monumentMarker(
    { kind: "statue", source: "osm", form: "sculpture", material, height },
    "statue",
    [0, 0]
  ).pieces;

test("an unmeasured sculpture of sheet metal is a plate, a cast or carved one a mass", () => {
  for (const material of ["Metall", "Stahl", "Edelstahl, Eisen"]) {
    const [plate, ...rest] = sculpture(material);
    expect(rest).toEqual([]);
    expect(plate.solid).toBe("block");
    expect(plate.depth).toBeLessThanOrEqual(0.2);
    expect(plate.height).toBe(2);
  }
  expect(sculpture("Stahl", 3)[0].height).toBeCloseTo(3);
  for (const material of [undefined, "Bronze", "Sandstein", "Metall, Glas"]) {
    expect(sculpture(material)[0].solid).toBe("pillar");
  }
});

test("an untyped monument keeps its kind's one marker", () => {
  expect(markerPieces("stone")).toEqual([
    { ...MARKER_SHAPE.stone, lift: 0, solid: "block" },
  ]);
  expect(markerPieces("statue")[0].solid).toBe("pillar");
});

describe("material tones", () => {
  test("a gilded figure shows its gold, a bronze one on granite both", () => {
    expect(markerTones("Kupfer, Blattgold")).toEqual({
      figure: MATERIAL_TONE.Blattgold,
      base: null,
    });
    expect(markerTones("Granit, Bronze")).toEqual({
      figure: MATERIAL_TONE.Bronze,
      base: MATERIAL_TONE.Granit,
    });
    expect(markerTones("Sandstein")).toEqual({
      figure: MATERIAL_TONE.Sandstein,
      base: MATERIAL_TONE.Sandstein,
    });
  });

  test("nothing named, or nothing with a tone, stays clay", () => {
    expect(markerTones()).toEqual({ figure: null, base: null });
    expect(markerTones("Glas, Kunststoff")).toEqual({
      figure: null,
      base: null,
    });
  });

  test("a tall relief is a figure on a pedestal, a low one all figure", () => {
    expect(figureShare(0.5, 2)).toBe(1);
    expect(figureShare(1, 8.5)).toBe(0);
    expect(figureShare(8, 8.5)).toBe(1);
    expect(figureShare(8.5 * 0.55, 8.5)).toBeCloseTo(0.5);
  });
});

describe("a measured monument as composed solids", () => {
  // the Goldener Reiter's cells on DOM1's 1 m grid (dm above ground)
  const reiter = {
    west: 0,
    north: 8,
    cols: 8,
    rows: 8,
    dm: [
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 42, 28, 0, 0, 0, 0, 0, 12, 59, 52, 41,
      0, 0, 0, 0, 53, 72, 65, 17, 0, 0, 0, 43, 51, 61, 22, 0, 0, 0, 14, 42, 48,
      44, 0, 0, 0, 0, 0, 0, 41, 27, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ],
  };

  test("a horse and rider: a pedestal, a body along its axis, an upright mass", () => {
    const m = measuredMarker(reiter, "statue");
    expect(m?.pieces.map((p) => p.solid)).toEqual(["block", "block", "pillar"]);
    const [pedestal, body, rider] = m?.pieces ?? [];
    expect(pedestal.lift).toBe(0);
    expect(pedestal.height).toBeGreaterThan(3.5);
    // the axis runs north-east, as the statue does
    expect((m?.yaw ?? 0) * (180 / Math.PI)).toBeCloseTo(54, -1);
    expect(body.width).toBeGreaterThan(body.depth * 1.5);
    expect(rider.lift + rider.height).toBeCloseTo(7.2, 1);
  });

  test("a low relief is one mass; an obelisk keeps its needle", () => {
    const low = { west: 0, north: 2, cols: 2, rows: 2, dm: [12, 10, 0, 0] };
    expect(measuredMarker(low, "stone")?.pieces).toHaveLength(1);
    const tall = measuredMarker(reiter, "column", "obelisk");
    expect(tall?.pieces.map((p) => p.solid)).toEqual(["block", "needle"]);
  });
});

describe("pedestals and finishes", () => {
  test("a pedestal is a plinth, a shaft and a cap; a low base one block", () => {
    const p = {
      solid: "block" as const,
      width: 2,
      depth: 1.5,
      height: 4,
      lift: 0,
    };
    const [foot, shaft, cap] = pedestalCourses(p);
    expect(foot.width).toBeGreaterThan(cap.width);
    expect(cap.width).toBeGreaterThan(shaft.width);
    expect(cap.lift + cap.height).toBeCloseTo(4);
    expect(pedestalCourses({ ...p, height: 0.5 })).toHaveLength(1);
  });

  test("a pedestal is masonry; a figure is gilded, patinated or worked", () => {
    expect(partFinish(undefined, true)).toBe(FINISH.dressed);
    expect(partFinish("Kupfer, Blattgold", false)).toBe(FINISH.gilded);
    expect(partFinish("Bronze, Granit", false)).toBe(FINISH.patina);
    expect(partFinish("Sandstein", false)).toBe(FINISH.worked);
    expect(partFinish(undefined, false)).toBe(FINISH.clay);
  });
});

const topOf = (pieces: { lift: number; height: number }[]) =>
  Math.max(...pieces.map((p) => p.lift + p.height));

describe("the QA's monument corrections", () => {
  test("a column is a round shaft on its pedestal under a capital, at its height", () => {
    const column = markerPieces("column", "column", 15.4);
    expect(column.map((p) => p.solid)).toEqual(["block", "shaft", "block"]);
    expect(topOf(column)).toBeCloseTo(15.4);
    // the shaft stands on the pedestal, the capital on the shaft
    expect(column[1].lift).toBeCloseTo(column[0].height);
    expect(column[2].lift).toBeCloseTo(column[1].lift + column[1].height);
  });

  test("a measured slim shaft named a column keeps its measured top", () => {
    const dm = [328, 300, 310, 120];
    const m = measuredMarker(
      { west: 0, north: 2, cols: 2, rows: 2, dm },
      "column",
      "column"
    );
    expect(topOf(m?.pieces ?? [])).toBeCloseTo(32.8);
    expect(topOf(markerPieces("column", "column", 40))).toBeCloseTo(40);
    // an obelisk at its tagged 29 m, no broader than one at three times its own
    const tall = markerPieces("column", "obelisk", 29);
    expect(topOf(tall)).toBeCloseTo(29);
    expect(tall[1].width).toBeCloseTo(
      markerPieces("column", "obelisk", 18)[1].width
    );
    // a statue stays within its scale
    expect(topOf(markerPieces("statue", "statue", 29))).toBeCloseTo(3.5 * 3);
  });

  test("an unmeasured marker faces its bearing, at its tagged else its open height", () => {
    const at: [number, number] = [411_000, 5_656_000];
    const faced = monumentMarker(
      { kind: "statue", source: "osm", form: "stele", a: 90 },
      "statue",
      at
    );
    expect(faced.yaw).toBeCloseTo(yawOfBearing(90));
    // no bearing: the stable hash, as before
    expect(
      monumentMarker({ kind: "statue", source: "osm" }, "statue", at).yaw
    ).toBeCloseTo(yawOf(...at));
    const open = monumentMarker(
      { kind: "statue", source: "osm", form: "statue", hm: 4.2 },
      "statue",
      at
    );
    expect(topOf(open.pieces)).toBeCloseTo(4.2);
    const tagged = monumentMarker(
      { kind: "statue", source: "osm", form: "statue", height: 6, hm: 4.2 },
      "statue",
      at
    );
    expect(topOf(tagged.pieces)).toBeCloseTo(6);
    // a measured relief wins over both
    const measured = monumentMarker(
      {
        kind: "statue",
        source: "osm",
        a: 90,
        hm: 4.2,
        relief: { west: 0, north: 1, cols: 2, rows: 1, dm: [12, 25] },
      },
      "statue",
      at
    );
    expect(topOf(measured.pieces)).toBeCloseTo(2.5);
  });

  test("a drinking fountain is a small, waist-high basin with a spout", () => {
    expect(pointBasinRadius(undefined)).toBe(POINT_BASIN_R);
    expect(pointBasinRadius(0.5)).toBe(0.5);
    expect(smallBasin(pointBasinRadius(0.5))).toBe(true);
    expect(smallBasin(POINT_BASIN_R)).toBe(false);
    const small = basinLevels([100], "basin", true);
    expect((small?.rim ?? 0) - 100).toBeCloseTo(0.8);
    expect(jetHeight(Math.PI * 0.25, "basin", true)).toBeCloseTo(0.3);
  });

  test("the jets run from mid-April to the end of October", () => {
    expect(fountainsRun(new Date(2026, 0, 15))).toBe(false);
    expect(fountainsRun(new Date(2026, 3, 10))).toBe(false);
    expect(fountainsRun(new Date(2026, 3, 20))).toBe(true);
    expect(fountainsRun(new Date(2026, 6, 1))).toBe(true);
    expect(fountainsRun(new Date(2026, 9, 30))).toBe(true);
    expect(fountainsRun(new Date(2026, 10, 15))).toBe(false);
  });

  test("a leap year and the small hours keep the season's ends", () => {
    expect(fountainsRun(new Date(2028, 3, 14))).toBe(false);
    expect(fountainsRun(new Date(2028, 3, 15))).toBe(true);
    expect(fountainsRun(new Date(2028, 9, 31, 23, 30))).toBe(true);
    expect(fountainsRun(new Date(2026, 3, 15, 0, 30))).toBe(true);
    expect(fountainsRun(new Date(2026, 10, 1))).toBe(false);
  });
});
