import { expect, test } from "bun:test";
import { standInPlaces } from "./stand-in-places";

const sources = {
  picks: [{ title: "Semperoper", x: 411_000.4, y: 5_656_000.6, h: 40 }],
  answer: [{ name: "Zwinger", x: 410_900, y: 5_656_100 }],
  stops: [{ title: "Am Elbufer", at: [411_100, 5_656_200, 112] as const }],
  landmarks: [
    {
      id: "Q1",
      name: "Frauenkirche",
      x: 411_500,
      y: 5_655_900,
      h: 91,
      links: 9,
    },
  ],
};

test("every source becomes a place of its kind", () => {
  const places = standInPlaces(sources);
  expect(places.map((p) => [p.kind, p.label])).toEqual([
    ["pick", "Semperoper"],
    ["answer", "Zwinger"],
    ["stop", "1. Am Elbufer"],
    ["landmark", "Frauenkirche"],
  ]);
});

test("a thing keeps its key while it stays where it is", () => {
  const again = standInPlaces({
    ...sources,
    picks: [{ ...sources.picks[0], title: "Sächsische Staatsoper" }],
  });
  expect(again[0].key).toBe(standInPlaces(sources)[0].key);
  expect(again[3].key).toBe("landmark:Q1");
});

test("a stop stands at the point looked at, not above it", () => {
  const stop = standInPlaces(sources)[2];
  expect(stop).toMatchObject({ x: 411_100, y: 5_656_200, z: 112, h: 0 });
});
