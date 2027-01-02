import { describe, expect, test } from "bun:test";
import { designCard, ifcTypeWord } from "./inquiry-design";
import type { DesignInquiry } from "./inquiry-design";

const asked: DesignInquiry = {
  kind: "design",
  file: "neubau.ifc",
  part: {
    name: "Außenwand Nord",
    type: "IfcWallStandardCase",
    id: "2O2Fr$t4X7Zf8NOew3FLOH",
    material: null,
  },
  partIndex: 3,
  placement: { east: 412_300.04, north: 5_657_420, base: 112.3, rotation: 15 },
  source: "file",
  triangles: 12_345,
  position: [412_301, 5_657_421],
  height: 121.96,
  aboveGround: 16.91,
  partSize: [8.24, 429.26, 3.35],
  design: null,
  copyright: null,
};

describe("a design's card", () => {
  test("an IFC element: its word and entity, its GlobalId", () => {
    const card = designCard(asked);
    expect(card.kicker).toBe("Entwurf");
    expect(card.title).toBe("Außenwand Nord");
    expect(card.id).toBe("2O2Fr$t4X7Zf8NOew3FLOH");
    expect(card.idLabel).toBe("IFC-GlobalId");
    const facts = Object.fromEntries(card.facts.map((f) => [f.label, f.value]));
    expect(facts.Bauteil).toBe("Wand (IfcWallStandardCase)");
    expect(facts.Rechtswert).toBe("412.300,0 m");
    expect(facts.Drehung).toBe("15,0° im Uhrzeigersinn");
    expect(facts.Datei).toBe("neubau.ifc");
    expect(card.sources[0].text).toContain("nur auf diesem Gerät");
  });

  test("a plan's surface: its class as the title, the place as its key", () => {
    const card = designCard({
      ...asked,
      file: "park.dxf",
      part: { name: null, type: "Rasen", id: null, material: null },
      placement: { ...asked.placement, rotation: 0 },
      source: "here",
    });
    expect(card.title).toBe("Rasen");
    expect(card.idLabel).toBe("Lage");
    const facts = Object.fromEntries(
      card.facts.map((f) => [f.label, [f.value, f.method]])
    );
    expect(facts.Fläche).toEqual(["Rasen", undefined]);
    expect(facts.Drehung).toBeUndefined();
    expect(facts.Platziert?.[1]).toBe("assumed");
  });

  test("a glTF's part: its design's title, its size, the asked point", () => {
    const card = designCard({
      ...asked,
      file: "carola.glb",
      part: {
        name: "Stahlhohlkasten West",
        type: null,
        id: null,
        material: "Stahl",
      },
      design: "Carolabrücke 3.0",
      copyright: "© Stadt Dresden",
    });
    const facts = Object.fromEntries(card.facts.map((f) => [f.label, f.value]));
    expect(facts.Entwurf).toBe("Carolabrücke 3.0");
    expect(facts["Maße des Bauteils"]).toBe("8,2 × 429,3 m, 3,4 m hoch");
    expect(facts.Hier).toBe("122 m ü. NHN, 16,9 m über Grund");
    expect(card.sources.map((s) => s.text)).toContain("© Stadt Dresden");
  });

  test("the asked point without ground under it, a part without extent", () => {
    const card = designCard({
      ...asked,
      aboveGround: null,
      partSize: [0, 0, 0],
    });
    const facts = Object.fromEntries(card.facts.map((f) => [f.label, f.value]));
    expect(facts.Hier).toBe("122 m ü. NHN");
    expect(facts["Maße des Bauteils"]).toBeUndefined();
  });

  test("IFC entities by their word", () => {
    expect(ifcTypeWord("IFCWINDOW")).toBe("Fenster");
    expect(ifcTypeWord("IFCSOMETHINGNEW")).toBe("Bauteil");
    expect(ifcTypeWord("Rasen")).toBeNull();
    expect(ifcTypeWord(null)).toBeNull();
  });
});
