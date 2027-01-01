import { expect, test } from "bun:test";
import {
  KERB_HEIGHT,
  KERB_WIDTH,
  kerbGeometry,
  kerbHeightAt,
  RAMP_M,
} from "./kerbs";

const offset = { cx: 0, cy: 0 };
const flat = () => 100;
/** A level road at 100 m, its south side (y < −0.1) at `high`. */
const pavementAt = (high: number) => (_x: number, y: number) =>
  y < -0.1 ? high : 100;
// Eastward, so the road (on the left) is to the north.
const east: [number, number][] = [
  [0, 0],
  [10, 0],
];

/** Ground that breaks at x = 5. */
const ridge = (x: number) => 100 + Math.min(x, 10 - x) * 0.1;
/** How many of the face's vertices stand at the bend (10, 0). */
const atBend = (y: number) => {
  const pos = kerbGeometry([[...east, [20, y]]], flat, offset)?.positions ?? [];
  return pos.filter((x, i) => i % 3 === 0 && x === 10 && pos[i + 2] === 0)
    .length;
};

test("a kerb is a face and a top, with columns only where it bends", () => {
  // straight on level ground: two columns of four vertices, two quads
  const straight = kerbGeometry([east], flat, offset);
  expect(straight?.positions.length).toBe(2 * 4 * 3);
  expect(straight?.indices.length).toBe(2 * 6);
  // the ground breaks at x = 5: one more column, its vertices shared
  const bent = kerbGeometry([east], ridge, offset);
  expect(bent?.positions.length).toBe(3 * 4 * 3);
  expect(bent?.indices.length).toBe(2 * 2 * 6);
  expect(kerbGeometry([], flat, offset)).toBeNull();
  expect(kerbGeometry([east], () => null, offset)).toBeNull();
});

test("a corner keeps its edge, a gentle bend is smooth", () => {
  expect(atBend(2)).toBe(3);
  // the corner's column twice, once per side
  expect(atBend(10)).toBe(6);
});

test("the stone stands its height above the road, its face toward it", () => {
  const g = kerbGeometry([east], flat, offset);
  const pos = g?.positions ?? [];
  const ys = pos.filter((_, i) => i % 3 === 1);
  expect(Math.max(...ys)).toBeCloseTo(100 + KERB_HEIGHT, 6);
  // The face normal points north: world −z (EPSG north is world −Z).
  expect(g?.normals[2]).toBe(-1);
  // the top comes out of the ground about KERB_WIDTH behind the face
  const back = Math.max(...pos.filter((_, i) => i % 3 === 2));
  expect(back).toBeGreaterThan(KERB_WIDTH);
  const out = (back * KERB_HEIGHT) / (KERB_HEIGHT + 0.01);
  expect(Math.abs(out - KERB_WIDTH)).toBeLessThan(0.03);
});

test("on a road lower than the pavement the top is level with the pavement", () => {
  // Pavement (south, y < 0) 0.3 m above the road: the stone tops out there.
  const step = pavementAt(100.3);
  const ys = (kerbGeometry([east], step, offset)?.positions ?? []).filter(
    (_, i) => i % 3 === 1
  );
  expect(Math.max(...ys)).toBeCloseTo(100.31, 6);
});

test("the top falls to the pavement at the back: no second step there", () => {
  // The smoothed DGM: the pavement (south) only 4 cm above the road.
  const ramp = pavementAt(100.04);
  const g = kerbGeometry([east], ramp, offset);
  const pos = g?.positions ?? [];
  const backs: number[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i + 2] > KERB_WIDTH) {
      backs.push(pos[i + 1]);
    }
  }
  expect(backs.length).toBeGreaterThan(0);
  for (const y of backs) {
    expect(y).toBeLessThan(100.04);
    expect(y).toBeGreaterThan(100);
  }
  // the face still stands the kerb's height over the road
  const ys = pos.filter((_, i) => i % 3 === 1);
  expect(Math.max(...ys)).toBeCloseTo(100 + KERB_HEIGHT, 6);
});

test("every triangle winds counter-clockwise about its normal", () => {
  const g = kerbGeometry([east], flat, offset);
  const p = g?.positions ?? [];
  const n = g?.normals ?? [];
  const at = g?.indices ?? [];
  expect(at.length).toBeGreaterThan(0);
  for (let i = 0; i < at.length; i += 3) {
    const t = at[i] * 3;
    const [ax, ay, az] = p.slice(t, t + 3);
    const [bx, by, bz] = p.slice(at[i + 1] * 3, at[i + 1] * 3 + 3);
    const [cx, cy, cz] = p.slice(at[i + 2] * 3, at[i + 2] * 3 + 3);
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const cross = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const dot = cross[0] * n[t] + cross[1] * n[t + 1] + cross[2] * n[t + 2];
    expect(dot).toBeGreaterThan(0);
  }
});

test("a lowered stretch stands its drop over the road and ramps back", () => {
  expect(kerbHeightAt(5, [])).toBe(KERB_HEIGHT);
  const low = [[4, 6, 0.03]] as const;
  expect(kerbHeightAt(5, low)).toBeCloseTo(0.03, 9);
  expect(kerbHeightAt(4, low)).toBeCloseTo(0.03, 9);
  // halfway up the ramp, then full beyond it
  expect(kerbHeightAt(6 + RAMP_M / 2, low)).toBeCloseTo(
    (0.03 + KERB_HEIGHT) / 2,
    9
  );
  expect(kerbHeightAt(6 + RAMP_M, low)).toBeCloseTo(KERB_HEIGHT, 9);
  expect(kerbHeightAt(1, low)).toBe(KERB_HEIGHT);
  // overlapping drops: the lower holds
  expect(kerbHeightAt(5, [...low, [4.5, 5.5, 0]])).toBe(0);
});

test("a kerb line's drops lower its face top there and nowhere else", () => {
  const g = kerbGeometry([{ coords: east, low: [[4, 6, 0.03]] }], flat, offset);
  const pos = g?.positions ?? [];
  expect(pos.length).toBeGreaterThan(0);
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    if (Math.abs(z) < 1e-6 && y > 100) {
      // a face-top vertex (on the line): its stone's height there
      let want: number | null = null;
      if (x >= 4 - 1e-6 && x <= 6 + 1e-6) {
        want = 0.03;
      } else if (x <= 4 - RAMP_M || x >= 6 + RAMP_M) {
        want = KERB_HEIGHT;
      }
      if (want !== null) {
        expect(y).toBeCloseTo(100 + want, 6);
      }
    }
  }
  // the stretch's ends are vertices: the profile bends there
  const xs = new Set(
    pos.filter((_, i) => i % 3 === 0).map((x) => x.toFixed(3))
  );
  for (const x of [3.5, 4, 6, 6.5]) {
    expect(xs.has(x.toFixed(3))).toBe(true);
  }
  // a flush stretch on a pavement above the road still meets the pavement
  const step = pavementAt(100.05);
  const flush = kerbGeometry(
    [{ coords: east, low: [[0, 10, 0]] }],
    step,
    offset
  );
  const ys = (flush?.positions ?? []).filter((_, i) => i % 3 === 1);
  expect(Math.max(...ys)).toBeCloseTo(100.06, 6);
  expect(flush?.joins.length).toBeGreaterThan(0);
});
