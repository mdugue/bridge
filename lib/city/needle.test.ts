import { expect, test } from "bun:test";
import { shortestTurnDeg, windShort } from "./needle";

test("a heading is named by the nearest of the eight winds", () => {
  expect([0, 359, 50, -90, 540].map(windShort)).toEqual([
    "N",
    "N",
    "NO",
    "W",
    "S",
  ]);
});

test("the needle turns the short way round", () => {
  expect(shortestTurnDeg(359, 1)).toBe(2);
  expect(shortestTurnDeg(1, 359)).toBe(-2);
  expect(shortestTurnDeg(-725, -5)).toBe(0);
  expect(shortestTurnDeg(10, 100)).toBe(90);
});
