import { expect, test } from "bun:test";
import {
  answerMarks,
  LANDMARK_DEFAULT_R,
  standInPlaces,
} from "./stand-in-places";

const sources = {
  picks: [
    { pick: 0, title: "Semperoper", x: 411_000.4, y: 5_656_000.6, h: 40 },
  ],
  answer: [{ name: "Zwinger", x: 410_900, y: 5_656_100 }],
  stops: [{ title: "Am Elbufer", at: [411_100, 5_656_200, 112] as const }],
  landmarks: [
    {
      id: "Q1",
      name: "Frauenkirche",
      x: 411_500,
      y: 5_655_900,
      h: 91,
      links: 9,
    },
  ],
};

test("every source becomes a place of its kind", () => {
  const places = standInPlaces(sources);
  expect(places.map((p) => [p.kind, p.label])).toEqual([
    ["pick", "Semperoper"],
    ["answer", "Zwinger"],
    ["stop", "1. Am Elbufer"],
    ["landmark", "Frauenkirche"],
  ]);
});

test("a thing keeps its key while it stays where it is", () => {
  const again = standInPlaces({
    ...sources,
    picks: [{ ...sources.picks[0], x: 411_000.1, pick: 3 }],
  });
  expect(again[0].key).toBe(standInPlaces(sources)[0].key);
  expect(again[3].key).toBe("landmark:Q1");
});

test("two things named at one address are two places; one named twice is one", () => {
  const places = standInPlaces({
    ...sources,
    answer: [
      { name: "Grünes Gewölbe", x: 411_470, y: 5_656_450 },
      { name: "Kupferstich-Kabinett", x: 411_470, y: 5_656_450 },
      { name: "Kupferstich-Kabinett", x: 411_470, y: 5_656_450 },
    ],
  });
  expect(places.filter((p) => p.kind === "answer")).toHaveLength(2);
});

test("an answer's place that is picked stands once, as the pick", () => {
  const places = standInPlaces({
    ...sources,
    answer: [{ name: "Semperoper (Antwort)", x: 411_010, y: 5_656_000 }],
  });
  expect(places.filter((p) => p.kind === "answer")).toHaveLength(0);
});

test("a stop stands at the point looked at, not above it", () => {
  const stop = standInPlaces(sources)[2];
  expect(stop).toMatchObject({ x: 411_100, y: 5_656_200, z: 112, h: 0 });
});

test("a picked landmark stands once, as the pick; its neighbour keeps its own", () => {
  const landmarks = [
    { ...sources.landmarks[0] },
    { ...sources.landmarks[0], id: "Q2", name: "Coselpalais", x: 411_640 },
  ];
  const places = standInPlaces({
    ...sources,
    landmarks,
    // a large block picked round the church: its reach is capped
    picks: [
      { pick: 0, title: "Frauenkirche", x: 411_510, y: 5_655_900, r: 300 },
    ],
  });
  expect(
    places.filter((p) => p.kind === "landmark").map((p) => p.label)
  ).toEqual(["Coselpalais"]);
});

test("a landmark the twin knows stands on its ground, with its own reach", () => {
  const [known] = standInPlaces({
    ...sources,
    picks: [],
    answer: [],
    stops: [],
    landmarks: [{ ...sources.landmarks[0], r: 40, z: 113 }],
  });
  expect(known).toMatchObject({ kind: "landmark", r: 40, z: 113 });
  const [bare] = standInPlaces({
    ...sources,
    picks: [],
    answer: [],
    stops: [],
  });
  expect(bare).toMatchObject({ kind: "landmark", r: LANDMARK_DEFAULT_R });
  expect(bare.z).toBeUndefined();
});

test("an answer's places carry its chips' numbers, a picked one on its pick", () => {
  const answer = [
    { name: "Semperoper (Antwort)", x: 411_010, y: 5_656_000 },
    { name: "Zwinger", x: 410_900, y: 5_656_100 },
    { name: "Nirgends", x: 0, y: 0 },
    { name: "Frauenkirche", x: 411_500, y: 5_655_900 },
  ];
  const places = standInPlaces({ ...sources, answer });
  const marks = answerMarks(answer, places);
  const pick = places.find((p) => p.kind === "pick");
  const zwinger = places.find((p) => p.kind === "answer");
  expect(pick && marks.get(pick.key)).toBe(1);
  expect(zwinger && marks.get(zwinger.key)).toBe(2);
  expect([...marks.values()]).toEqual([1, 2, 3, 4]);
  // the landmark stands as itself, with its height, as wanted as an
  // answer's place, and carries the number
  const kirche = places.filter((p) => p.label === "Frauenkirche");
  expect(kirche.map((p) => p.kind)).toEqual(["answer"]);
  expect(marks.get("landmark:Q1")).toBe(4);
});

test("an answer's place by a landmark a pick swallowed stands on its own", () => {
  const places = standInPlaces({
    picks: [{ pick: 0, title: "Schloss", x: 30, y: 0, r: 50 }],
    answer: [{ name: "Hof", x: -20, y: 0 }],
    stops: [],
    landmarks: [{ id: "Q9", name: "Turm", x: 0, y: 0, h: 50, links: 1, r: 80 }],
  });
  expect(places.map((p) => p.key)).toContain("answer:-20,0:Hof");
});
