import { expect, test } from "bun:test";
import { modeOf, parseCityTime, styleOf } from "./city-view-model";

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
