import { expect, test } from "bun:test";
import { BedIndex } from "./bed-index";
import type { Bed } from "./track-beds";

const bed: Bed = {
  coords: [
    [10, 50],
    [50, 50],
    [90, 50],
  ],
  z: [101, 101, 103],
  half: 2,
  drop: 0.1,
};

test("the bed index answers the profile, not the ground under it", () => {
  const index = new BedIndex([bed], 2);
  expect(index.levelAt(30, 51)).toBeCloseTo(101, 6);
  expect(index.levelAt(70, 51)).toBeCloseTo(102, 6);
});

test("a bed reaches its half and the margin, and ends flat", () => {
  const index = new BedIndex([bed], 2);
  expect(index.levelAt(50, 53.9)).not.toBeNull();
  expect(index.levelAt(50, 54.1)).toBeNull();
  // beyond its ends: none, however near
  expect(index.levelAt(9.9, 50)).toBeNull();
  expect(index.levelAt(90.1, 50)).toBeNull();
  // far outside the grid its segments reach
  expect(index.levelAt(5000, -5000)).toBeNull();
});

test("a corner belongs to the bed on both its outer and its inner side", () => {
  const corner: Bed = {
    coords: [
      [0, 0],
      [20, 0],
      [20, 20],
    ],
    z: [100, 100, 100],
    half: 2,
    drop: 0,
  };
  const index = new BedIndex([corner], 1);
  expect(index.levelAt(21, -1)).toBeCloseTo(100, 6);
  expect(index.levelAt(19, 1)).toBeCloseTo(100, 6);
});

test("between two beds the nearest answers", () => {
  const other: Bed = {
    ...bed,
    coords: [
      [10, 54],
      [90, 54],
    ],
    z: [110, 110],
  };
  const index = new BedIndex([bed, other], 2);
  expect(index.size).toBe(2);
  expect(index.levelAt(30, 51.5)).toBeCloseTo(101, 6);
  expect(index.levelAt(30, 52.5)).toBeCloseTo(110, 6);
});

test("no beds answer nothing", () => {
  expect(new BedIndex([], 2).levelAt(0, 0)).toBeNull();
});
