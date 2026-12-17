// layer-stages: where a data layer is well seen.
import { expect, test } from "bun:test";
import { bestStage, bikeStages, trafficStage } from "./layer-stages";

test("a busy stage nearby beats a busier one far off", () => {
  const near = { name: "a", weight: 100, x: 100, y: 0 };
  const far = { name: "b", weight: 300, x: 3000, y: 0 };
  expect(bestStage([far, near], { x: 0, y: 0 })?.name).toBe("a");
  expect(bestStage([], { x: 0, y: 0 })).toBeNull();
});

test("a counter's riders add up over its directions", () => {
  const [s] = bikeStages([
    {
      angleDeg: 0,
      directions: [
        { count: 12, toward: "A" },
        { count: 30, toward: "B" },
      ],
      id: "1",
      measuredAt: null,
      name: "Albertbrücke",
      where: "",
      x: 5,
      y: 6,
    },
  ]);
  expect(s).toEqual({
    name: "Zählstelle Albertbrücke",
    weight: 42,
    x: 5,
    y: 6,
  });
});

const line = (t: number, n: string) => ({
  geometry: {
    type: "LineString" as const,
    coordinates: [
      [0, 0],
      [10, 0],
      [20, 0],
    ] as [number, number][],
  },
  properties: { t, n },
});

test("a tile's busiest section stands at its middle", () => {
  expect(trafficStage([line(500, "A"), line(9000, "B")])).toMatchObject({
    name: "B",
    x: 10,
  });
  expect(trafficStage([])).toBeNull();
});
