import { expect, test } from "bun:test";
import { windShort } from "./needle";

test("a heading is named by the nearest of the eight winds", () => {
  expect([0, 359, 50, -90, 540].map(windShort)).toEqual([
    "N",
    "N",
    "NO",
    "W",
    "S",
  ]);
});
