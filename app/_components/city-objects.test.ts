import { expect, test } from "bun:test";
import { OBJECT_TEXTURE_WIDTH, objectBandRows } from "@/lib/city/city-mesh";
import type { StructuralMetadata } from "@/lib/city/property-table";
import { readObjectTable } from "./city-layer";
import { createCityObjects } from "./city-objects";

const metadata = (count: number): StructuralMetadata => ({
  dispose: () => {
    // (nothing held)
  },
  tableAccessors: [
    {
      count,
      properties: {},
      getPropertyValue: () => {},
      readColumn: () => false,
    },
  ],
});

/** The flags texel of object `i` (band 2, w). */
function flagOf(objects: ReturnType<typeof createCityObjects>, i: number) {
  const data = objects.texture.image.data as Float32Array;
  const band = OBJECT_TEXTURE_WIDTH * objectBandRows(objects.count) * 4;
  return data[2 * band + i * 4 + 3];
}

test("a tile's users mark its one texture together: the union of their marks", () => {
  const objects = createCityObjects(metadata(4), readObjectTable);
  const bare = flagOf(objects, 1);
  const quarter = {};
  const other = {};
  objects.setMarks(quarter, { marked: new Set([1]), niched: new Set() });
  const asked = flagOf(objects, 1);
  expect(asked).not.toBe(bare);
  // another quarter marking nothing leaves the first one's mark
  objects.setMarks(other, { marked: new Set(), niched: new Set() });
  expect(flagOf(objects, 1)).toBe(asked);
  objects.setMarks(other, { marked: new Set([1]), niched: new Set() });
  objects.setMarks(quarter, null);
  expect(flagOf(objects, 1)).toBe(asked);
  // the last one gone, the mark goes
  objects.setMarks(other, null);
  expect(flagOf(objects, 1)).toBe(bare);
  expect(objects.tableBytes).toBeGreaterThan(0);
  objects.dispose();
});
