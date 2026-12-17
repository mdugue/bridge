import { expect, test } from "bun:test";
import { objectQuarters, quarterAt, splitQuarters } from "./city-quarters";
import { writeTableGlb } from "./tile-glb";
import { readTableFile } from "../lib/city/object-table-glb";

const BOUNDS = [0, 0, 2000, 2000] as const;

/** One triangle a metre across at (x, y), of object `id`. */
function triangle(x: number, y: number) {
  return [x, y, 0, x + 1, y, 0, x, y + 1, 5];
}

test("a point's quarter: west and south own the middle lines", () => {
  expect(quarterAt(10, 10, BOUNDS)).toBe(0);
  expect(quarterAt(1500, 10, BOUNDS)).toBe(1);
  expect(quarterAt(10, 1500, BOUNDS)).toBe(2);
  expect(quarterAt(1000, 1000, BOUNDS)).toBe(3);
  expect(quarterAt(999.9, 999.9, BOUNDS)).toBe(0);
});

test("an object goes with its ensemble's middle, a part with its house", () => {
  // object 0 a house in the south-west by the middle line, object 1 its
  // plinth just over the line, object 2 a house in the north-east, object
  // 3 a building no vertex names
  const positions = new Float32Array([
    ...triangle(900, 900),
    ...triangle(900, 900),
    ...triangle(1001, 900),
    ...triangle(1500, 1500),
  ]);
  const ids = new Float32Array([0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2]);
  const ensemble = [0, 0, 2, 3];
  expect([...objectQuarters(positions, ids, ensemble, BOUNDS)]).toEqual([
    0, 0, 3, 0,
  ]);
});

test("the quarters each hold their objects' triangles whole, the empty ones none", () => {
  const positions = new Float32Array([
    ...triangle(100, 100),
    ...triangle(1500, 1500),
    ...triangle(110, 120),
  ]);
  const ids = new Float32Array([0, 0, 0, 1, 1, 1, 0, 0, 0]);
  const facade = new Int16Array(9 * 4).map((_, i) => i);
  const quarters = splitQuarters(
    {
      positions,
      normals: new Float32Array(positions.length).fill(1),
      attributes: { _FEATURE_ID_0: ids },
      vectors: { _FACADE: { array: facade, type: "VEC4" } },
    },
    [0, 1],
    BOUNDS
  );
  expect(quarters.map((q) => q.index)).toEqual([0, 3]);
  const [sw, ne] = quarters;
  expect([...(sw.input.attributes?._FEATURE_ID_0 ?? [])]).toEqual([
    0, 0, 0, 0, 0, 0,
  ]);
  expect(sw.input.positions.length).toBe(18);
  // the vertices' other attributes travel with them
  expect([...(ne.input.vectors?._FACADE.array.slice(0, 4) ?? [])]).toEqual([
    12, 13, 14, 15,
  ]);
  // a quarter's extent is its vertices'
  expect(ne.extent).toEqual([1500, 1500, 0, 1501, 1501, 5]);
  expect(sw.extent).toEqual([100, 100, 0, 111, 121, 5]);
});

test("a tile's table file reads back as the table it was written from", () => {
  const glb = writeTableGlb({
    className: "building",
    count: 3,
    properties: {
      baseZ: {
        type: "SCALAR",
        componentType: "FLOAT32",
        values: Float32Array.from([1, 2.5, 3]),
      },
      buildingId: { type: "STRING", values: ["a", "", "c"] },
      tint: {
        type: "VEC3",
        componentType: "FLOAT32",
        values: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]),
      },
    },
  });
  const table = readTableFile(glb).tableAccessors[0];
  expect(table.count).toBe(3);
  expect(table.getPropertyValue("baseZ", 1)).toBe(2.5);
  expect(table.getPropertyValue("buildingId", 2)).toBe("c");
  const tint = new Float32Array(9);
  expect(table.readColumn("tint", tint)).toBe(true);
  expect(Array.from(tint.subarray(3, 6))).toEqual([0, 1, 0]);
  expect(() => readTableFile(new Uint8Array(24))).toThrow(/not a glb/u);
});
