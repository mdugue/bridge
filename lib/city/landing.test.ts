import { expect, test } from "bun:test";
import { openHeading, placeBefore, wallsRound } from "./landing";
import type { LandingProbe } from "./landing";

/** A city of boxes [x0, z0, x1, z1]; seen along a way in 0.25 m steps. */
function boxes(...solid: [number, number, number, number][]): LandingProbe {
  const built = (x: number, z: number) =>
    solid.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  return {
    isFree: (x, z) => !built(x, z),
    roomAhead: (x, z, heading, far) => {
      for (let m = 0; m < far; m += 0.25) {
        if (built(x + Math.sin(heading) * m, z - Math.cos(heading) * m)) {
          return m;
        }
      }
      return far;
    },
  };
}

/** A box's four walls as an outline's triangles, 20 m high. */
function walls(x0: number, z0: number, x1: number, z1: number): number[] {
  const ring = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
  return ring.flatMap(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % 4];
    return [
      ax,
      0,
      az,
      bx,
      0,
      bz,
      ax,
      20,
      az,
      bx,
      0,
      bz,
      bx,
      20,
      bz,
      ax,
      20,
      az,
    ];
  });
}

test("a landing keeps its heading where there is room, and turns off a wall", () => {
  const open = boxes();
  expect(openHeading(open, 0, 0, 1)).toBe(1);
  // a wall 3 m ahead (north), a street to both sides
  const street = boxes([-40, -13, 40, -3]);
  const turned = openHeading(street, 0, 0, 0);
  expect(street.roomAhead(0, 0, turned, 30)).toBeGreaterThan(15);
  expect(Math.abs(turned)).toBeLessThan(Math.PI);
});

test("a place before a wall sees it, off its foot and with room about it", () => {
  // a house north, one flies onto its south wall; another south of it
  const city = boxes([-20, -20, 20, 0], [-20, 30, 20, 50]);
  const spot = placeBefore(city, { x: 0, z: 0 }, 0);
  expect(spot?.facing).toBe(true);
  expect(spot?.z).toBeGreaterThan(5);
  expect(spot?.z).toBeLessThan(30);
  // it looks north, at the wall
  expect(Math.cos(spot?.heading ?? Math.PI)).toBeGreaterThan(0.7);
});

test("a building asked for is seen whole, from its open side", () => {
  // a yard of 10 m on the side one comes from (south), a square north
  const [x0, z0, x1, z1] = [-15, -15, 15, 15] as const;
  const city = boxes([x0, z0, x1, z1], [-60, 25, 60, 45]);
  const spot = placeBefore(
    city,
    {
      x: 0,
      z: 0,
      height: 20,
      wallAt: wallsRound(walls(x0, z0, x1, z1), 0, 0),
    },
    0
  );
  expect(spot?.facing).toBe(true);
  expect(spot?.away).toBeGreaterThanOrEqual(14);
  // not in the yard
  expect((spot?.z ?? 99) > 15 && Math.abs(spot?.x ?? 0) < 15).toBe(false);
});

test("a building is seen square on, not at its corner", () => {
  const [x0, z0, x1, z1] = [-12, -12, 12, 12] as const;
  const front = { height: 20, wallAt: wallsRound(walls(x0, z0, x1, z1), 0, 0) };
  // one comes from the south-west, looking at the corner
  const spot = placeBefore(
    boxes([x0, z0, x1, z1]),
    { x: 0, z: 0, ...front, square: 0 },
    Math.PI / 4
  );
  const { heading } = spot ?? { heading: Number.NaN };
  expect(Math.abs(Math.sin(2 * heading))).toBeLessThan(0.01);
  // north or east, not away from where one looked
  expect(Math.cos(heading - Math.PI / 4)).toBeGreaterThan(0.7);
});

test("nowhere to stand is said", () => {
  expect(placeBefore(boxes([-99, -99, 99, 99]), { x: 0, z: 0 }, 0)).toBeNull();
});

test("a building's walls round its middle", () => {
  const reach = wallsRound(walls(-10, -4, 10, 4), 0, 0);
  expect(reach(1, 0)).toBeCloseTo(10, 6);
  expect(reach(0, -1)).toBeCloseTo(4, 6);
  const [dx, dz] = [Math.SQRT1_2, Math.SQRT1_2];
  expect(reach(dx, dz)).toBeCloseTo(4 / dz, 6);
  // off the middle, outside: nothing that way
  expect(wallsRound(walls(10, 10, 20, 20), 0, 0)(-1, 0)).toBe(0);
});
