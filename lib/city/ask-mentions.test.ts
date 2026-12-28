import { expect, test } from "bun:test";
import { mentionRuns, placeLabel } from "./ask-mentions";

const places = [{ name: "Kreuzkirche" }, { name: "Residenzschloss Dresden" }];

test("each shown place is linked where the text first names it", () => {
  const runs = mentionRuns(
    "Die Kreuzkirche ist älter als das Residenzschloss. Die Kreuzkirche brannte.",
    places,
    "Dresden"
  );
  expect(runs).toEqual([
    { text: "Die " },
    { text: "Kreuzkirche", place: 0 },
    { text: " ist älter als das " },
    { text: "Residenzschloss", place: 1 },
    { text: ". Die Kreuzkirche brannte." },
  ]);
});

test("a case ending belongs to the name, a longer word does not", () => {
  const runs = mentionRuns(
    "Am Kreuzkirchplatz steht nichts; der Turm des Residenzschlosses schon.",
    places,
    "Dresden"
  );
  expect(runs.filter((r) => "place" in r)).toEqual([
    { text: "Residenzschlosses", place: 1 },
  ]);
});

test("a text without the places is one run", () => {
  expect(mentionRuns("Nichts davon.", places, "Dresden")).toEqual([
    { text: "Nichts davon." },
  ]);
  expect(mentionRuns("", places, "Dresden")).toEqual([]);
});

test("a place is linked once across an answer's paragraphs", () => {
  const linked = new Set<number>();
  const first = mentionRuns("Die Kreuzkirche.", places, "Dresden", linked);
  const second = mentionRuns(
    "Wieder die Kreuzkirche.",
    places,
    "Dresden",
    linked
  );
  expect(first.filter((r) => "place" in r)).toHaveLength(1);
  expect(second).toEqual([{ text: "Wieder die Kreuzkirche." }]);
});

test("a place is named as a reader says it", () => {
  expect(
    placeLabel("Kügelgenhaus – Museum der Dresdner Romantik", "Dresden")
  ).toBe("Kügelgenhaus");
  expect(placeLabel("Pöppelmannbrücke (Grimma)", "Grimma")).toBe(
    "Pöppelmannbrücke"
  );
  expect(placeLabel("Frauenkirche, München", "München")).toBe("Frauenkirche");
  expect(placeLabel("Residenzschloss Dresden", "Dresden")).toBe(
    "Residenzschloss"
  );
  expect(placeLabel("Erich-Kästner-Denkmal", "Dresden")).toBe(
    "Erich-Kästner-Denkmal"
  );
});

test("a text may name a place by its short name or its noun", () => {
  const named = [
    { name: "Kügelgenhaus – Museum der Dresdner Romantik" },
    { name: "Katholische Hofkirche" },
    { name: "Blaues Wunder" },
  ];
  const runs = mentionRuns(
    "Vom Kügelgenhaus sieht man diese Hofkirche nicht, das Wunder auch nicht.",
    named,
    "Dresden"
  );
  expect(runs.filter((r) => "place" in r)).toEqual([
    { text: "Kügelgenhaus", place: 0 },
    { text: "Hofkirche", place: 1 },
  ]);
});

const link = (text: string, named: { name: string }[]) =>
  mentionRuns(text, named, "Leipzig")
    .filter((r) => "place" in r)
    .map((r) => r.text);

test("a noun names no place another place or another name could mean", () => {
  // two Rathäuser: neither is called by the bare noun
  expect(
    link("Das Alte Rathaus steht am Markt, das Neue Rathaus am Ring.", [
      { name: "Neues Rathaus" },
      { name: "Altes Rathaus" },
    ])
  ).toEqual(["Alte Rathaus", "Neue Rathaus"]);
  // one Rathaus, but the text means the other
  expect(
    link("Am Alten Rathaus beginnt der Weg.", [{ name: "Neues Rathaus" }])
  ).toEqual([]);
  expect(
    link("Am Alten Rathaus beginnt der Weg.", [{ name: "Altes Rathaus" }])
  ).toEqual(["Alten Rathaus"]);
  expect(link("Das neue Rathaus", [{ name: "Neues Rathaus" }])).toEqual([
    "neue Rathaus",
  ]);
  expect(
    link("Vor dem prächtigen Rathaus", [{ name: "Neues Rathaus" }])
  ).toEqual(["Rathaus"]);
  // a name that goes on is another name
  expect(
    link("Vom Bahnhof Mitte fährt die S-Bahn.", [
      { name: "Neustädter Bahnhof" },
    ])
  ).toEqual([]);
  // nouns and names in -er are no adjectives
  expect(link("Der Wilhelm stand hier.", [{ name: "Kaiser Wilhelm" }])).toEqual(
    []
  );
  // linked where the text first names it, by whichever name
  expect(
    mentionRuns(
      "Die Hofkirche, die Katholische Hofkirche, ist die größte Kirche.",
      [{ name: "Katholische Hofkirche" }],
      "Dresden"
    ).find((r) => "place" in r)
  ).toEqual({ text: "Hofkirche", place: 0 });
});

test("a name first met inside another place's longer name is linked where it stands alone", () => {
  const market = [{ name: "Altmarkt" }, { name: "Altmarkt-Galerie" }];
  const runs = mentionRuns(
    "Der Altmarkt-Galerie gegenüber liegt der Altmarkt.",
    market,
    "Dresden"
  );
  expect(
    runs.flatMap((r) => ("place" in r ? [[r.text, r.place]] : []))
  ).toEqual([
    ["Altmarkt-Galerie", 1],
    ["Altmarkt", 0],
  ]);
});

test("a short noun's name is found declined, though the noun alone is not its name", () => {
  const garden = [{ name: "Großer Garten" }];
  const declined = mentionRuns(
    "Im Großen Garten steht das Palais.",
    garden,
    "Dresden"
  );
  expect(declined.some((r) => "place" in r && r.text === "Großen Garten")).toBe(
    true
  );
  const alone = mentionRuns("Der Garten ist groß.", garden, "Dresden");
  expect(alone.some((r) => "place" in r)).toBe(false);
});

test("a longer name said again shadows the shorter one inside it, in the text and across paragraphs", () => {
  const both = [{ name: "Altmarkt-Galerie" }, { name: "Altmarkt" }];
  const linked = new Set<number>();
  const first = mentionRuns(
    "Die Altmarkt-Galerie ist groß.",
    both,
    "Dresden",
    linked
  );
  expect(first.some((r) => "place" in r && r.place === 0)).toBe(true);
  const next = mentionRuns(
    "In der Altmarkt-Galerie gibt es Läden. Der Altmarkt liegt daneben.",
    both,
    "Dresden",
    linked
  );
  expect(next.flatMap((r) => ("place" in r ? [r.text] : []))).toEqual([
    "Altmarkt",
  ]);
  expect(next.map((r) => r.text).join("")).toBe(
    "In der Altmarkt-Galerie gibt es Läden. Der Altmarkt liegt daneben."
  );
  expect(next.findIndex((r) => "place" in r)).toBe(1);
});
