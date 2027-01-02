import { describe, expect, test } from "bun:test";
import { BRIEF_FACTS, designBrief } from "./design-brief";

const title = (sceneName: string, rootName?: string) =>
  designBrief({ sceneName, rootName })?.title ?? null;

describe("designBrief", () => {
  test("takes the scene's name, its flat extras and the copyright", () => {
    const brief = designBrief({
      sceneName: "Carolabrücke 3.0",
      sceneExtras: {
        Team: "FHECOR · TSSB",
        "Breite (m)": 32.5,
        "Stützweiten (m)": [40, 60, 120],
        Höhen: { Scheitel: 121.965, Lichtraum: 115.31 },
        Barrierefrei: true,
      },
      copyright: "© Stadt Dresden (Entwurf), Zwilling: city walk",
    });
    expect(brief).toEqual({
      title: "Carolabrücke 3.0",
      facts: [
        { label: "Team", value: "FHECOR · TSSB" },
        { label: "Breite (m)", value: "32,5" },
        { label: "Stützweiten (m)", value: "40 · 60 · 120" },
        { label: "Höhen", value: "Scheitel 121,965 · Lichtraum 115,31" },
        { label: "Barrierefrei", value: "ja" },
      ],
      copyright: "© Stadt Dresden (Entwurf), Zwilling: city walk",
    });
  });

  test("names the root node where the scene has no name, keys as words", () => {
    const brief = designBrief({
      rootName: "Pavillon",
      rootExtras: { bauherr_in: "Stadt", hoehe_m: 12 },
    });
    expect(brief?.title).toBe("Pavillon");
    expect(brief?.facts.map((f) => f.label)).toEqual(["Bauherr in", "Hoehe m"]);
  });

  test("an exporter's own name for a scene is no title", () => {
    expect(title("Scene", "Turm A")).toBe("Turm A");
    expect(title("AuxScene")).toBeNull();
    expect(title("Scene.001", "Sketchfab_model")).toBeNull();
    expect(title("Scene Nord")).toBe("Scene Nord");
  });

  test("leaves out what is deep, empty, not finite or said twice", () => {
    const brief = designBrief({
      sceneName: "A",
      sceneExtras: {
        name: "A",
        tief: { a: { b: 1 } },
        leer: "  ",
        nan: Number.NaN,
        gemischt: [1, { x: 2 }],
        ok: "ja",
      },
      rootExtras: { ok: "nochmal", neu: 3 },
    });
    expect(brief?.facts).toEqual([
      { label: "Ok", value: "ja" },
      { label: "Neu", value: "3" },
    ]);
  });

  test("cuts long lines and keeps a brief short", () => {
    const extras = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`k${i}`, "x".repeat(400)])
    );
    const brief = designBrief({ sceneExtras: extras });
    expect(brief?.facts).toHaveLength(BRIEF_FACTS);
    expect(brief?.facts[0]?.value).toHaveLength(240);
    expect(brief?.facts[0]?.value.endsWith("…")).toBe(true);
  });

  test("is null for a file that says nothing of itself", () => {
    expect(designBrief({})).toBeNull();
    expect(designBrief({ sceneName: " ", sceneExtras: [1, 2] })).toBeNull();
  });
});
