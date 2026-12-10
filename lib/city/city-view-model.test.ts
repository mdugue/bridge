import { expect, test } from "bun:test";
import {
  modeOf,
  parseCityTime,
  placesInView,
  projectPlace,
  styleOf,
} from "./city-view-model";

test("setTime reads a clock, a day, or both", () => {
  expect(parseCityTime("9:05")).toEqual({ uhrzeit: "09:05" });
  expect(parseCityTime("20:15 Uhr")).toEqual({ uhrzeit: "20:15" });
  expect(parseCityTime("2026-06-21")).toEqual({ datum: "2026-06-21" });
  expect(parseCityTime("2026-06-21T05:30")).toEqual({
    datum: "2026-06-21",
    uhrzeit: "05:30",
  });
  expect(typeof parseCityTime("abends")).toBe("string");
  expect(typeof parseCityTime("2026-13-01")).toBe("string");
});

test("a style and a mode are named by id or by word", () => {
  expect(styleOf("Film noir")).toBe("noir");
  expect(styleOf("pastel")).toBe("pastel");
  expect(styleOf("Ölbild")).toBeNull();
  expect(modeOf("Fliegen")).toBe("fly");
  expect(modeOf("Modell")).toBe("model");
  expect(modeOf("schwimmen")).toBeNull();
});

const camera = {
  epsg: { x: 0, y: 0 },
  fov: 60,
  headingDeg: 0,
  pitchDeg: 0,
  pos: { y: 100 },
};

test("a place ahead stands in the picture's middle, one behind nowhere", () => {
  const ahead = projectPlace(camera, 1, { name: "A", x: 0, y: 100, z: 100 });
  expect(ahead?.x).toBeCloseTo(0.5);
  expect(ahead?.y).toBeCloseTo(0.5);
  expect(ahead?.depth).toBeCloseTo(100);
  expect(projectPlace(camera, 1, { name: "B", x: 0, y: -100 })).toBeNull();
  // east of the line of sight: right of the middle
  const right = projectPlace(camera, 1, { name: "C", x: 20, y: 100, z: 100 });
  expect(right?.x).toBeGreaterThan(0.5);
  // looking east, the place to the north stands left
  const east = { ...camera, headingDeg: 90 };
  expect(
    projectPlace(east, 1, { name: "D", x: 100, y: 20, z: 100 })?.x
  ).toBeLessThan(0.5);
});

test("the places in view: nearest first, each name once", () => {
  const places = [
    { name: "Fern", x: 0, y: 2000, z: 100 },
    { name: "Nah", x: 0, y: 50, z: 100 },
    { name: "nah", x: 5, y: 300, z: 100 },
    { name: "Hinten", x: 0, y: -50, z: 100 },
  ];
  expect(placesInView(camera, 1, places).map((p) => p.name)).toEqual([
    "Nah",
    "Fern",
  ]);
});
