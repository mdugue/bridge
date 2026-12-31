import { expect, test } from "bun:test";
import { isDoubleTap, pairIntent } from "./touch";

test("isDoubleTap accepts quick nearby taps only", () => {
  const first = { timeMs: 1000, x: 100, y: 100 };
  expect(isDoubleTap(first, { timeMs: 1200, x: 110, y: 95 })).toBe(true);
  // Too slow.
  expect(isDoubleTap(first, { timeMs: 1500, x: 100, y: 100 })).toBe(false);
  // Too far apart.
  expect(isDoubleTap(first, { timeMs: 1100, x: 200, y: 100 })).toBe(false);
  // No first tap.
  expect(isDoubleTap(null, { timeMs: 1100, x: 100, y: 100 })).toBe(false);
});

test("two fingers going up together tilt; spreading or turning zooms", () => {
  expect(pairIntent({ rise: -5, spread: 0.01, twist: 0.01 })).toBeNull();
  expect(pairIntent({ rise: -20, spread: 0.02, twist: 0.03 })).toBe("tilt");
  expect(pairIntent({ rise: 20, spread: 0.02, twist: -0.03 })).toBe("tilt");
  expect(pairIntent({ rise: -5, spread: 0.09, twist: 0 })).toBe("zoom");
  expect(pairIntent({ rise: -30, spread: -0.2, twist: 0 })).toBe("zoom");
  expect(pairIntent({ rise: 0, spread: 0, twist: 0.2 })).toBe("zoom");
});
