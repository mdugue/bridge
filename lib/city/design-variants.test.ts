import { describe, expect, test } from "bun:test";
import {
  factRows,
  shortTitles,
  variantGroups,
  variantMark,
} from "./design-variants";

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

  test("two formats of one design keep their own placements", () => {
    expect(groups("a.glb", "a.ifc", "a.ifc.lage.json", "a.lage.json")).toEqual([
      ["a.glb", "a.lage.json"],
      ["a.ifc", "a.ifc.lage.json"],
    ]);
    expect(groups("a.glb", "a.ifc", "a.ifc.lage.json")?.[0]).toEqual(["a.glb"]);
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

  test("titles lose what they share", () => {
    expect(
      shortTitles([
        "Carolabrücke 3.0 – FHECOR · TSSB",
        "Carolabrücke – GRASSL · gmp",
      ])
    ).toEqual(["FHECOR · TSSB", "GRASSL · gmp"]);
    expect(
      shortTitles(["Schule: Nord: Halle", "Schule: Nord: Hof – klein"])
    ).toEqual(["Halle", "Hof – klein"]);
    // nothing shared, nothing left without it, or one alone
    expect(shortTitles(["Turm – hoch", "Riegel – lang"])).toEqual([
      "Turm – hoch",
      "Riegel – lang",
    ]);
    expect(shortTitles(["Halle", "Halle – West"])).toEqual([
      "Halle",
      "Halle – West",
    ]);
    expect(shortTitles(["Halle – West"])).toEqual(["Halle – West"]);
  });

  test("facts side by side, in the order they first come", () => {
    expect(
      factRows([
        [
          { label: "Breite", value: "32,5 m" },
          { label: "Team", value: "A" },
        ],
        [
          { label: "Team", value: "B" },
          { label: "Höhe", value: "3 m" },
        ],
      ])
    ).toEqual([
      { label: "Breite", values: ["32,5 m", null] },
      { label: "Team", values: ["A", "B"] },
      { label: "Höhe", values: [null, "3 m"] },
    ]);
  });
});
