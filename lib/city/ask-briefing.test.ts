import { describe, expect, test } from "bun:test";
import {
  BRIEFING_MARK,
  briefingFor,
  briefingText,
  namedLandmarks,
  questionOnly,
  withoutNotes,
  parseBriefings,
  withNotesOnQuestions,
} from "./ask-briefing";
import { knowledgeOf } from "./ask-knowledge";
import type { StadtwissenIndex, WissenTile } from "./stadtwissen";

const landmark = (
  id: string,
  name: string,
  x: number,
  y: number,
  links: number
) => ({
  id,
  name,
  tile: "t",
  x,
  y,
  h: 40,
  links,
  objects: [],
  facts: { label: name, claims: { P84: [{ v: `Baumeister von ${name}` }] } },
});

const INDEX: StadtwissenIndex = {
  epsg: 25_833,
  site: "dresden",
  sources: {},
  tiles: [{ id: "t", file: "stadtwissen_t.json" }],
  landmarks: [
    landmark("Q1", "Frauenkirche", 1000, 1200, 48),
    landmark("Q2", "Residenzschloss Dresden", 900, 1000, 30),
    landmark("Q3", "Zwinger", 5000, 5000, 40),
  ],
};
const TILE: WissenTile = {
  tile: "t",
  monuments: [],
  buildings: [
    { id: "b1", addr: "Neumarkt 1", x: 1010, y: 1010, z: 110 },
    { id: "b2", x: 1020, y: 1000, z: 110 },
    { id: "b3", name: "Kirche", x: 1000, y: 1200, z: 110, wd: "Q1" },
  ],
};
const K = knowledgeOf(INDEX, [TILE]);

describe("namedLandmarks", () => {
  test("finds a landmark by its name or its bare name, as whole words", () => {
    expect(
      namedLandmarks(K, "Wer baute das Residenzschloss?", "Dresden").map(
        (l) => l.id
      )
    ).toEqual(["Q2"]);
    expect(
      namedLandmarks(K, "Wie alt ist der zwinger", "Dresden").map((l) => l.id)
    ).toEqual(["Q3"]);
    // a part of a word is no name
    expect(namedLandmarks(K, "Zwingermauer", "Dresden")).toEqual([]);
  });
});

describe("briefingFor", () => {
  test("the pose, the landmark ahead with its facts and the nearest entries", () => {
    const b = briefingFor(K, "Was ist das?", "Dresden", {
      x: 1000,
      y: 1000,
      blick_grad: 0,
      hoehe_ue_nn: 112.4,
    });
    expect(b?.besucher).toEqual({
      x: 1000,
      y: 1000,
      blick_grad: 0,
      hoehe_ue_nn: 112,
    });
    expect(b?.voraus?.name).toBe("Frauenkirche");
    expect(JSON.stringify(b?.voraus)).toContain("Baumeister von Frauenkirche");
    // only named or addressed buildings, nearest first
    expect(b?.in_der_naehe?.map((h) => h.id)).toContain("b1");
    expect(b?.in_der_naehe?.map((h) => h.id)).not.toContain("b2");
    expect(b?.genannt).toBeUndefined();
  });

  test("a landmark ahead that the question names comes once", () => {
    const b = briefingFor(K, "Wer baute die Frauenkirche?", "Dresden", {
      x: 1000,
      y: 1000,
      blick_grad: 0,
    });
    expect(b?.voraus?.name).toBe("Frauenkirche");
    expect(b?.genannt).toBeUndefined();
  });

  test("without a pose, only what the question names; nothing at all is null", () => {
    expect(
      briefingFor(K, "Wie alt ist der Zwinger?", "Dresden", null)?.genannt?.map(
        (f) => f.name
      )
    ).toEqual(["Zwinger"]);
    expect(briefingFor(K, "Hallo", "Dresden", null)).toBeNull();
  });
});

describe("the briefing under the question", () => {
  const note = briefingText({ besucher: { x: 1, y: 2 } });

  test("is cut off for the visitor's own words", () => {
    expect(note.startsWith(BRIEFING_MARK)).toBe(true);
    expect(questionOnly(`Was ist das?${note}`)).toBe("Was ist das?");
    expect(questionOnly("Was ist das?")).toBe("Was ist das?");
    const asked = [
      { role: "user", content: "Was ist das?" },
      { role: "user", content: [{ type: "text", content: "Und das?" }] },
      { role: "user", parts: [{ type: "text", content: "Und hier?" }] },
      { role: "assistant", content: `Ein Haus.${note}` },
    ];
    expect(
      withoutNotes(withNotesOnQuestions(asked, [note, note, note]))
    ).toEqual(asked);
  });

  test("goes under its own question, whatever its shape, and nowhere else", () => {
    const rows = [
      { role: "user", content: "Erste Frage" },
      { role: "assistant", content: "Antwort" },
      { role: "user", content: "Zweite Frage" },
      { role: "assistant", content: "", toolCalls: [] },
    ];
    const out = withNotesOnQuestions(rows, [null, note]);
    expect(out[0]).toBe(rows[0]);
    expect(out[2]).toEqual({ role: "user", content: `Zweite Frage${note}` });
    expect(rows[2]?.content).toBe("Zweite Frage");
    expect(
      withNotesOnQuestions(
        [{ role: "user", parts: [{ type: "text", content: "Frage" }] }],
        [note]
      )[0]
    ).toEqual({
      role: "user",
      parts: [
        { type: "text", content: "Frage" },
        { type: "text", content: note },
      ],
    });
    expect(withNotesOnQuestions([{ role: "assistant" }], [note])).toEqual([
      { role: "assistant" },
    ]);
  });

  test("the card's briefings: objects of a sane size, one per question", () => {
    const long = { besucher: { text: "x".repeat(9000) } };
    expect(parseBriefings("nope", 2)).toEqual([]);
    expect(parseBriefings([{ voraus: {} }, [], long, { a: 1 }], 3)).toEqual([
      { voraus: {} },
      null,
      null,
    ]);
  });
});

describe("what the Detailansicht shows", () => {
  test("a building by its id, with the landmark it belongs to", () => {
    const b = briefingFor(K, "Erzähl mir davon.", "Dresden", {
      x: 2000,
      y: 2000,
      auswahl: { art: "Gebäude", id: "b3", x: 1000, y: 1200 },
    });
    expect(b?.ausgewaehlt).toMatchObject({
      art: "Gebäude",
      id: "b3",
      wahrzeichen: { id: "Q1", name: "Frauenkirche" },
    });
  });

  test("a building the Stadtwissen lacks, or a tree, is only what the card says", () => {
    // its named neighbour 2 m away is not it
    const unknown = briefingFor(K, "Was ist das?", "Dresden", {
      x: 2000,
      y: 2000,
      auswahl: { art: "Gebäude", id: "nope", x: 1011, y: 1012 },
    })?.ausgewaehlt;
    expect(unknown).toMatchObject({ art: "Gebäude", id: "nope" });
    expect(unknown?.hinweis).toBeString();
    const tree = briefingFor(K, "Was ist das?", "Dresden", {
      x: 2000,
      y: 2000,
      auswahl: { art: "Baum", x: 1010, y: 1010 },
    })?.ausgewaehlt;
    expect(tree).toMatchObject({ art: "Baum", x: 1010 });
    expect(tree?.hinweis).toBeString();
  });
  test("a design's part is what its card says, marked as planned, never the Stadtwissen's", () => {
    // it stands where the Stadtwissen has a building: the briefing does
    // not take it for that building
    const part = briefingFor(K, "Wie fügt sich das ein?", "Dresden", {
      x: 2000,
      y: 2000,
      auswahl: {
        art: "Entwurf",
        name: "Pfeiler D",
        entwurf: "Carolabrücke 3.0",
        masse: [9.2, 3.5, 14.1],
        x: 1000,
        y: 1200,
      },
    })?.ausgewaehlt;
    expect(part).toMatchObject({
      art: "Entwurf",
      entwurf: "Carolabrücke 3.0",
      masse: [9.2, 3.5, 14.1],
    });
    expect(part?.hinweis).toContain("nicht gebaut");
    expect(part?.wahrzeichen).toBeUndefined();
  });
});
