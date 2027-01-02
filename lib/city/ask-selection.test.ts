import { describe, expect, test } from "bun:test";
import {
  askSelection,
  parseAskSelection,
  sameSelection,
  selectionQuestions,
} from "./ask-selection";
import type { DesignInquiry } from "./inquiry-design";

const part: DesignInquiry = {
  kind: "design",
  file: "wettbewerb-vertraulich.glb",
  part: { name: null, type: null, id: "GUID-1", material: "Sandstein" },
  partIndex: 3,
  placement: { east: 412_300, north: 5_657_420, base: 112.3, rotation: 15 },
  source: "file",
  triangles: 12_345,
  position: [412_301.4, 5_657_421.6],
  height: 121.96,
  aboveGround: 16.91,
  partSize: [8.24, 429.26, 3.35],
  design: "Carolabrücke 3.0",
  copyright: "Entwurf: TSSB",
};

describe("the selection a question carries", () => {
  test("is checked: a known kind, short words, whole metres", () => {
    expect(
      parseAskSelection({
        art: "Gebäude",
        id: "DESN_1",
        name: "Haus",
        x: 1.6,
        y: 2.2,
      })
    ).toEqual({ art: "Gebäude", id: "DESN_1", name: "Haus", x: 2, y: 2 });
    expect(parseAskSelection({ art: "Rakete", x: 1, y: 2 })).toBeUndefined();
    expect(parseAskSelection({ art: "Baum", name: "a\\nb", x: 1 })).toEqual({
      art: "Baum",
      name: "a\\nb",
    });
    expect(parseAskSelection({ art: "Baum", name: "a\nb" })).toEqual({
      art: "Baum",
    });
    expect(parseAskSelection("Gebäude")).toBeUndefined();
  });

  test("a design's part carries its title, size and height, checked; nothing else", () => {
    expect(
      parseAskSelection({
        art: "Entwurf",
        name: "Pfeiler D",
        entwurf: "Carolabrücke 3.0",
        masse: [9.24, 3.5, 14.06],
        hoehe_ue_nn: 121.62,
        ueber_grund: 16.94,
        datei: "geheim.glb",
        x: 412_200.4,
        y: 5_656_800.6,
      })
    ).toEqual({
      art: "Entwurf",
      name: "Pfeiler D",
      entwurf: "Carolabrücke 3.0",
      masse: [9.2, 3.5, 14.1],
      hoehe_ue_nn: 121.6,
      ueber_grund: 16.9,
      x: 412_200,
      y: 5_656_801,
    });
    // a size that is not three lengths, or a title on another kind, goes
    expect(
      parseAskSelection({ art: "Entwurf", masse: [1, -2, 3], x: 1, y: 2 })
    ).toEqual({ art: "Entwurf", x: 1, y: 2 });
    expect(
      parseAskSelection({ art: "Baum", entwurf: "x", x: 1, y: 2 })
    ).toEqual({ art: "Baum", x: 1, y: 2 });
  });

  test("the same thing picked anew is the same; the card offers questions by kind", () => {
    expect(
      sameSelection(
        { art: "Gebäude", id: "a", x: 1, y: 1 },
        { art: "Gebäude", id: "a", x: 9, y: 9 }
      )
    ).toBe(true);
    expect(
      sameSelection({ art: "Baum", x: 1, y: 1 }, { art: "Baum", x: 2, y: 3 })
    ).toBe(true);
    expect(
      sameSelection({ art: "Baum", x: 1, y: 1 }, { art: "Baum", x: 9, y: 1 })
    ).toBe(false);
    // a tower's parts stand over one another
    const base = {
      art: "Entwurf",
      hoehe_ue_nn: 115,
      name: "Sockel",
      x: 1,
      y: 1,
    };
    expect(sameSelection(base, { ...base, x: 2 })).toBe(true);
    expect(sameSelection(base, { ...base, name: "Dach" })).toBe(false);
    expect(sameSelection(base, { ...base, hoehe_ue_nn: 180 })).toBe(false);
    expect(selectionQuestions({ art: "Denkmal" })[0]).toBe(
      "Wer oder was ist das?"
    );
  });
});

describe("a design's part asked from its card", () => {
  test("goes as its card shows it: title, size, height — never file, id, material or placement", () => {
    const about = askSelection(part);
    expect(about).toEqual({
      art: "Entwurf",
      entwurf: "Carolabrücke 3.0",
      masse: [8.2, 429.3, 3.4],
      hoehe_ue_nn: 122,
      ueber_grund: 16.9,
      x: 412_301,
      y: 5_657_422,
    });
    expect(JSON.stringify(about)).not.toMatch(/vertraulich|GUID|Sandstein/u);
    // a part with its own name goes by it, and the card asks how it fits
    const named = askSelection({
      ...part,
      part: { ...part.part, name: "Pfeiler D" },
    });
    expect(named?.name).toBe("Pfeiler D");
    expect(selectionQuestions(named ?? { art: "" })[0]).toBe(
      "Wie fügt sich das in die Umgebung ein?"
    );
  });

  test("a title cut within an emoji still goes in a header", () => {
    const about = askSelection({ ...part, design: `${"x".repeat(78)}🌉 lang` });
    expect(about?.entwurf).toHaveLength(80);
    expect(() => encodeURIComponent(about?.entwurf ?? "")).not.toThrow();
  });
});
