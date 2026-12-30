import { describe, expect, test } from "bun:test";
import { variantGroups, variantMark } from "./design-variants";

/** The groups by name, of files picked by name. */
const groups = (...names: string[]) =>
  variantGroups(names.map((name) => ({ name })))?.map((g) =>
    g.map((f) => f.name)
  ) ?? null;

describe("design variants", () => {
  test("whole designs picked together are variants, each with its placement", () => {
    expect(
      groups("a.glb", "B.lage.json", "b.GLB", "c.ifc", "x.lage.json")
    ).toEqual([["a.glb"], ["b.GLB", "B.lage.json"], ["c.ifc"]]);
  });

  test("a placement saved from the panel finds its design in any format", () => {
    expect(
      groups("a.ifc", "b.3dm", "a.ifc.lage.json", "b.3dm.lage.json")
    ).toEqual([
      ["a.ifc", "a.ifc.lage.json"],
      ["b.3dm", "b.3dm.lage.json"],
    ]);
  });

  test("one design, or one with its resources, stays one", () => {
    expect(groups("a.glb")).toBeNull();
    expect(groups("a.glb", "a.lage.json")).toBeNull();
    expect(groups("a.gltf", "a.bin", "b.glb", "c.glb")).toBeNull();
    expect(groups("park.shp", "park.dbf")).toBeNull();
  });

  test("marks", () => {
    expect([0, 1, 3].map(variantMark)).toEqual(["A", "B", "D"]);
  });
});
