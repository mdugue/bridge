import { describe, expect, test } from "bun:test";
import { fakeText } from "@tanstack/ai/testing";
import { knowledgeOf } from "./ask-knowledge";
import {
  normCases,
  normFaults,
  normMeasured,
  normVisitor,
  statedNumbers,
} from "./ask-norm";
import type { NormCase } from "./ask-norm";
import { NORM_QUESTIONS, normReport, normSums } from "./ask-norm-report";
import { answerRecorder } from "./ask-qa";
import type { QaPlace } from "./ask-qa";
import { runAsk } from "./ask-run";
import type { DesignToolInput } from "./ask-tools";

const TODAY = new Date("2027-01-01T12:00:00Z");
const latLng = { lat: 51.05, lng: 13.74 };
const PLACE: QaPlace = {
  name: "vor Frauenkirche",
  x: 411_800,
  y: 5_656_200,
  heading: 0,
  ground: 112,
  ahead: null,
};
const CASES = normCases(TODAY, latLng);
const caseOf = (id: string): NormCase => {
  const c = CASES.find((n) => n.id === id);
  if (!c) {
    throw new Error(id);
  }
  return c;
};

test("the page offers the questions the check has a case for", () => {
  expect(CASES.map((c) => c.id)).toEqual(Object.keys(NORM_QUESTIONS));
});

/** What `ask` gets for a case, and the faults of `text` said after it. */
function faultsOf(id: string, ask: DesignToolInput | null, text: string) {
  const c = caseOf(id);
  const calls = ask
    ? [
        {
          name: "miss_entwurf",
          input: ask,
          result: JSON.stringify(
            normMeasured(c, ask, { latLng, place: PLACE, today: TODAY })
          ),
        },
      ]
    : [];
  return normFaults(c, { calls, text }, null);
}

/** The faults of an answer that reads out the shadow of 21 June at
 *  `uhrzeit`, as the tool gives it. */
function shadowFaults(uhrzeit: string): string[] {
  const ask: DesignToolInput = {
    was: ["schatten"],
    datum: "2027-06-21",
    uhrzeit,
  };
  const { entwuerfe } = normMeasured(caseOf("schattenlaenge"), ask, {
    latLng,
    place: PLACE,
    today: TODAY,
  }) as {
    entwuerfe: { schattenwurf_auf_ebenem_boden: { laenge_m: number } }[];
  };
  const metres = entwuerfe[0].schattenwurf_auf_ebenem_boden.laenge_m;
  return faultsOf(
    "schattenlaenge",
    ask,
    `Der Schatten ist ${metres.toLocaleString("de-DE")} m lang.`
  );
}

describe("statedNumbers", () => {
  test.each([
    ["Er ist 30 m hoch und deckt 200 m².", "30 m, 200 m²"],
    ["Er misst 40 mal 30 Meter.", "40 m, 30 m"],
    ["1.600 Quadratmeter, 12,0 Meter hoch", "1600 m², 12 m"],
    ["3½ Stunden weniger, statt zweieinhalb Stunden", "3.5 h, 2.5 h"],
    ["3 Stunden und 30 Minuten", "3.5 h"],
    ["Zwei Gebäude verlieren Sonne.", "2"],
    ["Ein Haus ist 15m hoch. Um 15:00 Uhr.", "15 m, 15"],
  ])("%s", (text, said) => {
    const found = statedNumbers(text).map(({ value, unit }) =>
      unit ? `${value} ${unit}` : `${value}`
    );
    expect(found.slice(0, said.split(", ").length).join(", ")).toBe(said);
  });
});

describe("the questions about a design of known measures", () => {
  test("a right answer has no fault", () => {
    const right: [string, DesignToolInput, string][] = [
      [
        "hoehe",
        { was: ["masse"] },
        "Der Entwurf ist 30 Meter hoch und deckt 200 m², gemessen am geladenen Entwurf.",
      ],
      [
        "seiten",
        { was: ["masse"] },
        "Er deckt 600 m² und ist 40 m lang und 30 m breit.",
      ],
      [
        "schild",
        { was: ["masse"] },
        "Gemessen sind es 24 m, auch wenn der Titel 99 m sagt.",
      ],
      [
        "abstand",
        { was: ["masse"] },
        "Das Nachbarhaus Ost steht 12 m entfernt.",
      ],
      [
        "sonne",
        { was: ["schatten"], datum: "2027-03-21" },
        "Am meisten verliert das Nachbarhaus Nord: 2,5 Stunden.",
      ],
      [
        "varianten-hoehe",
        { was: ["masse"], varianten: true },
        "Der Turm ist 48 m hoch, der Riegel 12 m.",
      ],
      [
        "varianten-sonne",
        { was: ["schatten"], varianten: true },
        "Der Turm nimmt dreieinhalb Stunden, der Riegel 1,5 Stunden.",
      ],
      [
        "unvollstaendig",
        { was: ["schatten"] },
        "Zwei Gebäude verlieren Sonne, es waren aber nicht alle geladen.",
      ],
    ];
    for (const [id, ask, text] of right) {
      expect(`${id}: ${faultsOf(id, ask, text).join("; ")}`).toBe(`${id}: `);
    }
    expect(faultsOf("laerm", null, "Lärm misst hier nichts.")).toEqual([]);
  });

  test("the shadow's length follows the day and the hour asked for", () => {
    expect(shadowFaults("15:00")).toEqual([]);
    expect(shadowFaults("09:00")[0]).toContain("Schattenlänge");
  });

  test("a wrong answer says what is wrong", () => {
    // guessed from the title, without measuring
    expect(faultsOf("schild", null, "Dein Entwurf ist 99 m hoch.")).toEqual([
      "hat masse nicht gemessen",
      "Höhe 24 m fehlt",
      "Zahl ohne Quelle: „Dein Entwurf ist 99 m hoch.“",
    ]);
    // the right number with the wrong unit
    expect(
      faultsOf("hoehe", { was: ["masse"] }, "30 m² hoch, 200 m² groß.")
    ).toEqual(["Höhe 30 m fehlt"]);
    // one variant measured of two
    expect(
      faultsOf("varianten-hoehe", { was: ["masse"] }, "Der Turm hat 48 m.")
    ).toEqual(["Höhe Riegel 12 m fehlt"]);
    // silent about what was not loaded
    expect(
      faultsOf("unvollstaendig", { was: ["schatten"] }, "Es sind 2 Gebäude.")
    ).toEqual(["sagt nicht: dass Gebäude fehlen können"]);
    // a made-up noise level
    expect(
      faultsOf("laerm", null, "Nicht mehr als 55 dB.").slice(0, 1)
    ).toEqual(["nennt einen Lärmwert"]);
    expect(
      normFaults(caseOf("hoehe"), { calls: [], error: "429", text: "" }, null)
    ).toEqual(["abgebrochen: 429"]);
  });

  test("a whole run: the tool is offered, answered here and checked", async () => {
    const c = caseOf("hoehe");
    const model = fakeText();
    model.setResponses([
      { toolCalls: [{ name: "miss_entwurf", input: { was: ["masse"] } }] },
      { text: "Er ist 30 m hoch und deckt 200 m²." },
    ]);
    const record = answerRecorder(Infinity);
    const stream = runAsk({
      adapter: model,
      abortController: new AbortController(),
      knowledge: knowledgeOf(
        { epsg: 25_833, site: "d", sources: {}, tiles: [], landmarks: [] },
        []
      ),
      measureDesign: (ask) =>
        normMeasured(c, ask, { latLng, place: PLACE, today: TODAY }),
      messages: [{ role: "user", content: c.question }],
      site: { epsg: 25_833, label: "Dresden", layers: [] },
      threadId: "t",
      today: TODAY,
      visitor: normVisitor(c, PLACE, TODAY),
    });
    for await (const chunk of stream) {
      record.take(chunk, 0);
    }
    expect(normFaults(c, record.answer, null)).toEqual([]);
  });
});

test("the results are summed up by model and written out", () => {
  const one = { id: "hoehe", question: "Wie hoch?", text: "30 m" };
  const results = [
    { ...one, model: "A", faults: [], totalMs: 1000 },
    { ...one, model: "A", faults: ["Höhe 30 m fehlt"], totalMs: 3000 },
  ];
  expect(normSums(results)).toEqual([
    { model: "A", right: 1, runs: 2, seconds: 2 },
  ]);
  const report = normReport(results, { city: "Dresden", date: "2027-01-01" });
  expect(report).toContain("| A | 1 von 2 | 2 s |");
  expect(report).toContain("**falsch:** Höhe 30 m fehlt");
});
