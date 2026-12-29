import { describe, expect, test } from "bun:test";
import { designStem, variantGroups, variantMark } from "./design-variants";

describe("design variants", () => {
  test("whole designs picked together are variants, each with its placement", () => {
    expect(
      variantGroups(["a.glb", "B.lage.json", "b.GLB", "c.ifc", "x.lage.json"])
    ).toEqual([[0], [2, 1], [3]]);
  });

  test("one design, or one with its resources, stays one", () => {
    expect(variantGroups(["a.glb"])).toBeNull();
    expect(variantGroups(["a.glb", "a.lage.json"])).toBeNull();
    expect(variantGroups(["a.gltf", "a.bin", "b.glb", "c.glb"])).toBeNull();
    expect(variantGroups(["park.shp", "park.dbf"])).toBeNull();
  });

  test("stems and marks", () => {
    expect(designStem("Carola-TSSB.lage.json")).toBe("carola-tssb");
    expect(designStem("Carola-TSSB.glb")).toBe("carola-tssb");
    expect([0, 1, 3].map(variantMark)).toEqual(["A", "B", "D"]);
  });
});
