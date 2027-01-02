import { expect, test } from "bun:test";
import { LatticeHeights } from "./lattice-heights";

test("a point is unknown, then its height, or known to have no ground", () => {
  const heights = new LatticeHeights();
  expect(heights.get(3, -7)).toBeUndefined();
  heights.set(3, -7, 112.25);
  heights.set(-7, 3, null);
  expect(heights.get(3, -7)).toBe(112.25);
  expect(heights.get(-7, 3)).toBeNull();
  heights.set(3, -7, 0);
  expect(heights.get(3, -7)).toBe(0);
});

test("a yard's worth of points survives the table growing", () => {
  const heights = new LatticeHeights();
  const side = 150;
  for (let x = -side; x < side; x += 1) {
    for (let z = -side; z < side; z += 1) {
      heights.set(x * 64, z * 64, x * 1000 + z);
    }
  }
  let wrong = 0;
  for (let x = -side; x < side; x += 1) {
    for (let z = -side; z < side; z += 1) {
      wrong += heights.get(x * 64, z * 64) === x * 1000 + z ? 0 : 1;
    }
  }
  expect(wrong).toBe(0);
  expect(heights.get(side * 64, 0)).toBeUndefined();
});
