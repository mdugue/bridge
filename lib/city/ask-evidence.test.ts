import { describe, expect, test } from "bun:test";
import {
  claimsOf,
  evidenceCount,
  passagesOf,
  sentencesOf,
  weighAnswer,
} from "./ask-evidence";

describe("sentencesOf", () => {
  test("splits at a sentence's end, not after an ordinal or an abbreviation", () => {
    const text =
      "Sie entstand im 18. Jahrhundert. Der Bau, z. B. die Kuppel, ist steinern! Was noch?";
    const s = sentencesOf(text);
    expect(s).toEqual([
      "Sie entstand im 18. Jahrhundert. ",
      "Der Bau, z. B. die Kuppel, ist steinern! ",
      "Was noch?",
    ]);
    expect(s.join("")).toBe(text);
  });
});

describe("claimsOf", () => {
  test("numbers from ten, German thousands and decimals, centuries; no calendar day", () => {
    expect(
      claimsOf(
        "Am 21. Dezember: 2 Türme, 94,2 m hoch, 1.200 Plätze, gebaut 1743 im 18. Jahrhundert."
      )
    ).toEqual([
      { number: 94.2 },
      { number: 1200 },
      { number: 1743 },
      { century: 18 },
    ]);
  });
});

const FACTS = {
  label: "fakten",
  data: JSON.stringify({
    name: "Frauenkirche",
    h: 94.2,
    quelle: "Wikidata, LoD2",
    beschreibung: "Kirche in Dresden",
    aussagen: { Architekt: "George Bähr", Bauzeit: "1726; 1743" },
  }),
};

describe("weighAnswer", () => {
  test("a sentence whose numbers the data holds is borne out, with its source", () => {
    const [p] = weighAnswer(
      [
        "Die Kuppel ist rund 94 m hoch. Fertig wurde sie 1743. Der Wiederaufbau endete 2005.",
      ],
      [FACTS]
    );
    expect(p?.map((s) => s.standing)).toEqual(["belegt", "belegt", "unbelegt"]);
    expect(p?.[0]?.quellen).toEqual(["Wikidata, LoD2"]);
  });

  test("a year must match, a measure may stray a little; a century fits its years", () => {
    const [p] = weighAnswer(
      [
        "Gebaut wurde ab 1725. Sie ist 110 m hoch. Sie stammt aus dem 18. Jahrhundert.",
      ],
      [FACTS]
    );
    expect(p?.map((s) => s.standing)).toEqual([
      "unbelegt",
      "unbelegt",
      "belegt",
    ]);
  });

  test("a sentence without numbers is borne out by a name the data knows, else free", () => {
    const [p] = weighAnswer(
      [
        "Den Entwurf schuf George Bähr. Sie ist ein Symbol der Versöhnung. Eine Kirche in Dresden.",
      ],
      [FACTS]
    );
    // the description is no name: only names and Wikidata's statements are
    expect(p?.map((s) => s.standing)).toEqual(["belegt", "frei", "frei"]);
  });

  test("a stated fact names the sentence's source before an entry's mere name", () => {
    const [p] = weighAnswer(
      ["Die Frauenkirche baute George Bähr."],
      [
        {
          label: "Stadtmodell",
          data: { rangfolge: [{ name: "Frauenkirche", wert: 94.2 }] },
        },
        {
          label: "Vorab",
          data: {
            genannt: [
              {
                name: "Frauenkirche",
                quelle: "Wikidata",
                aussagen: { Architekt: "George Bähr" },
              },
            ],
          },
        },
      ]
    );
    expect(p?.[0]?.quellen).toEqual(["Wikidata"]);
  });

  test("an entry without a source of its own takes the source's label; the count", () => {
    const weighed = weighAnswer(
      ["Du stehst 112 m über dem Meer. Das ist 300 m hoch."],
      [{ label: "Szene", data: { besucher: { hoehe_ue_nn: 112 } } }]
    );
    expect(weighed[0]?.[0]?.quellen).toEqual(["Szene"]);
    expect(evidenceCount(weighed)).toEqual({ belegt: 1, unbelegt: 1 });
  });

  test("ids, links, positions and distances vouch for nothing; names match whole words", () => {
    const near = {
      label: "Stadtmodell",
      data: {
        besucher: { x: 1850, y: -1320 },
        in_der_naehe: [
          { id: "m1912_40", name: "Markt", abstand: 1790, x: 1888, y: 4 },
        ],
        quellen: ["https://www.wikidata.org/wiki/Q1743"],
      },
    };
    const [p] = weighAnswer(
      [
        "Erbaut wurde sie 1850. Umgebaut 1912. Am Marktplatz steht ein Brunnen. Mehr: https://www.wikidata.org/wiki/Q41314.",
      ],
      [near]
    );
    expect(p?.map((s) => s.standing)).toEqual([
      "unbelegt",
      "unbelegt",
      "frei",
      "frei",
    ]);
  });

  test("a dotted date vouches for its year, a decimal never for its fraction", () => {
    const [p] = weighAnswer(
      ["Zerstört wurde sie 1945. Das Wasser stand 24 m hoch."],
      [{ label: "Wikidata", data: { zerstoert: "15.2.1945", pegel: "91,24" } }]
    );
    expect(p?.map((s) => s.standing)).toEqual(["belegt", "unbelegt"]);
  });

  test("the sun bears out what is said of it; the clock the scene is set to only excuses", () => {
    const [p] = weighAnswer(
      [
        "Der Turm ist 30 Meter hoch. Er wurde 2026 gebaut. Es ist 14:30 Uhr. Die Sonne sinkt um 15.58 Uhr. Dunkel ist es um 17 Uhr. Das Museum schließt um 16 Uhr.",
      ],
      [
        {
          label: "Stadtmodell",
          data: {
            besucher: {
              zeit: "Mittwoch, 10. Dezember 2026 um 14:30",
              sonne: { untergang: "15:58" },
            },
          },
        },
      ]
    );
    expect(p?.map((s) => s.standing)).toEqual([
      "unbelegt",
      "unbelegt",
      "frei",
      "belegt",
      "unbelegt",
      "unbelegt",
    ]);
  });

  test("the nearest of several fitting values bears a sentence out", () => {
    const [p] = weighAnswer(
      ["Der Turm ist 94 m hoch."],
      [
        {
          label: "Stadtmodell",
          data: [
            { h: 90, quelle: "LoD2" },
            { h: 94.2, quelle: "Wikidata" },
          ],
        },
      ]
    );
    expect(p?.[0]).toMatchObject({ quellen: ["Wikidata"], funde: ["94,2"] });
  });
});

const passages = (text: string) =>
  passagesOf(weighAnswer([text], [FACTS])[0] ?? []);

describe("passagesOf", () => {
  test("neighbours with the same source are one passage, with what it holds", () => {
    const [first, ...rest] = passages(
      "Sie ist rund 94 m hoch. Fertig wurde sie 1743 nach Plänen von George Bähr. Sie ist ein Symbol."
    );
    expect(first).toHaveLength(2);
    expect(first?.flatMap((s) => s.funde)).toEqual([
      "94,2",
      "1743",
      "George Bähr",
    ]);
    expect(rest).toHaveLength(1);
  });

  test("a sentence nothing bears out parts two passages and stands alone", () => {
    const found = passages(
      "Fertig wurde sie 1743. Zerstört 1945. Zerstört 1946. Gebaut ab 1726."
    );
    expect(found.map((p) => p[0]?.standing)).toEqual([
      "belegt",
      "unbelegt",
      "unbelegt",
      "belegt",
    ]);
  });
});
