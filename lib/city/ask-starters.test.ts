import { expect, test } from "bun:test";
import {
  STARTERS,
  genderOf,
  placesAround,
  starterPool,
  starterQuestions,
  withArticle,
  withEvidence,
} from "./ask-starters";
import { designQuestions } from "./design-questions";

/** A fixed draw: the same numbers every run. */
function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 16_807) % 2_147_483_647;
    return (s - 1) / 2_147_483_646;
  };
}

const LANDMARKS = [
  { name: "Frauenkirche", x: 0, y: 300 },
  { name: "Zwinger", x: 400, y: -100 },
  { name: "Semperoper", x: -500, y: -600 },
];

test("a landmark's article comes from its name's ending, or quotes stand in", () => {
  expect(genderOf("Frauenkirche")).toBe("f");
  expect(genderOf("Residenzschloss Dresden")).toBe(null);
  expect(withArticle("Zwinger", "dat")).toBe("dem Zwinger");
  expect(withArticle("Residenzschloss", "nom")).toBe("das Residenzschloss");
  expect(withArticle("Kulturpalast", "nom")).toBe("der Kulturpalast");
  expect(withArticle("Yenidze", "nom")).toBe("„Yenidze“");
});

test("the landmark ahead is the one the view looks at, the nearest the one beside", () => {
  const north = placesAround({
    at: { x: 0, y: 0, headingDeg: 0 },
    landmarks: LANDMARKS,
  });
  expect(north.ahead?.name).toBe("Frauenkirche");
  expect(north.near?.name).toBe("Frauenkirche");
  // looking east, the Zwinger is 14° off the centre and ahead
  const east = placesAround({
    at: { x: 0, y: 0, headingDeg: 90 },
    landmarks: LANDMARKS,
  });
  expect(east.ahead?.name).toBe("Zwinger");
  // looking north-west: nothing ahead within 25°
  const away = placesAround({
    at: { x: 0, y: 0, headingDeg: 300 },
    landmarks: LANDMARKS,
  });
  expect(away.ahead).toBeNull();
});

test("a set holds four different questions, the first about the place", () => {
  for (let seed = 1; seed < 40; seed += 1) {
    const qs = starterQuestions(
      {
        at: { x: 0, y: 0, headingDeg: 0 },
        now: new Date(2026, 9, 30, 18, 0),
        landmarks: LANDMARKS,
        layers: ["tramLayer"],
      },
      seeded(seed)
    );
    expect(qs).toHaveLength(STARTERS);
    expect(new Set(qs).size).toBe(STARTERS);
    // ahead: asked by what is seen, not named before the answer
    expect(qs[0]).not.toContain("Frauenkirche");
    expect(
      qs.filter(
        (q) =>
          q.includes(" Comic") ||
          q.includes("noir") ||
          q.includes("Architekturmodell")
      ).length
    ).toBeLessThanOrEqual(1);
    for (const q of qs) {
      expect(q.length).toBeLessThanOrEqual(72);
    }
  }
});

test("with a design loaded, what one asks of it comes first", () => {
  const ctx = {
    at: { x: 0, y: 0, headingDeg: 0 },
    now: new Date(2026, 9, 30, 18, 0),
    landmarks: LANDMARKS,
    layers: [],
  };
  for (const designs of [1, 3]) {
    const qs = starterQuestions({ ...ctx, designs }, seeded());
    expect(qs).toHaveLength(STARTERS);
    expect(qs.slice(0, 3)).toEqual(designQuestions(designs));
    expect(qs.slice(0, 3).join(" ").includes("Variante")).toBe(designs > 1);
  }
  expect(designQuestions(0)).toEqual([]);
});

test("without a camera or landmarks the place question is the neighbourhood's", () => {
  const qs = starterQuestions(
    {
      at: null,
      now: new Date(2026, 11, 20, 9, 0),
      landmarks: [],
      layers: [],
    },
    seeded(7)
  );
  expect(qs).toHaveLength(STARTERS);
  expect(qs.join(" ")).not.toContain("Elbe");
});

test("no question asks what the data cannot say", () => {
  const pool = starterPool({
    at: { x: 0, y: 0, headingDeg: 300 },
    now: new Date(2026, 11, 10, 23, 0),
    landmarks: [],
    layers: ["tramLayer", "trafficLayer", "bikeLayer"],
  })
    .map((c) => c.question)
    .join(" ");
  for (const gone of [
    "Weihnachtsmärkte",
    "angestrahlt",
    "gezählt",
    "ältesten Häuser",
    "nach einer Frau",
    "kleinste",
  ]) {
    expect(pool).not.toContain(gone);
  }
});

test("a name of several words takes no article: none to decline, none misled by a place's name", () => {
  expect(withArticle("Altes Rathaus", "nom")).toBe("„Altes Rathaus“");
  expect(withArticle("Schloss Moritzburg", "dat")).toBe("„Schloss Moritzburg“");
  expect(withArticle("Altmarkt-Galerie", "nom")).toBe("die Altmarkt-Galerie");
});

test("the hour and the season are the city's, not the device's", () => {
  // 21:30 UTC on 30 June is 23:30 in the city: night there
  const pool = starterPool({
    at: null,
    now: new Date(Date.UTC(2026, 5, 30, 21, 30)),
    landmarks: [],
    layers: [],
  })
    .map((c) => c.question)
    .join(" ");
  expect(pool).toContain("Sonnenaufgang");
  expect(pool).not.toContain("blauen Stunde");
  // 23:30 UTC on 30 November is 1 December there
  const winter = starterPool({
    at: null,
    now: new Date(Date.UTC(2026, 10, 30, 23, 30)),
    landmarks: [],
    layers: [],
  })
    .map((c) => c.question)
    .join(" ");
  expect(winter).toContain("Dezembernachmittag");
});

const ctx = (belege?: ("architekt" | "entstehung")[]) => ({
  at: { x: 0, y: 0, headingDeg: 0 },
  now: new Date(2026, 9, 30, 18, 0),
  landmarks: [{ name: "Frauenkirche", x: 0, y: 300, belege }],
  layers: [],
});
const ort = (c: ReturnType<typeof ctx>) =>
  starterPool(c)
    .filter((q) => q.kind === "ort")
    .map((q) => q.question);

test("a landmark's question only where the twin holds its answer", () => {
  expect(ort(ctx())).toEqual(["Was ist das für ein Bau vor mir?"]);
  expect(ort(ctx(["architekt"]))).toContain(
    "Wer hat den Bau vor mir entworfen?"
  );
});

test("withEvidence takes what the read route knows by name or place", () => {
  const out = withEvidence(
    [
      { name: "Zwinger", x: 0, y: 0 },
      { name: "Hofkirche", x: 500, y: 0 },
    ],
    [
      { name: "Zwinger", x: 3, y: 3, belege: ["architekt"] },
      { name: "Katholische Hofkirche", x: 520, y: 0, belege: ["baustil"] },
    ]
  );
  expect(out.map((l) => l.belege)).toEqual([["architekt"], ["baustil"]]);
  // a neighbour's facts are not its own
  const near = withEvidence(
    [{ name: "Denkmal X", x: 0, y: 0 }],
    [{ name: "Frauenkirche", x: 50, y: 0, belege: ["architekt"] }]
  );
  expect(near[0].belege).toBeUndefined();
});
