import { expect, test } from "bun:test";
import { knowledgeOf } from "./ask-knowledge";
import { countedOf, countIn, measure, rankIn } from "./ask-measure";
import type { StadtwissenIndex, WissenTile } from "./stadtwissen";

const INDEX: StadtwissenIndex = {
  epsg: 25_833,
  site: "dresden",
  sources: {},
  tiles: [
    { id: "t", file: "t.json" },
    { id: "u", file: "u.json" },
  ],
  landmarks: [
    {
      id: "Q1",
      name: "Frauenkirche",
      tile: "t",
      x: 100,
      y: 100,
      z: 110,
      h: 94,
      links: 40,
      objects: ["a"],
      facts: { label: "Frauenkirche", claims: { P571: [{ v: "1726" }] } },
    },
  ],
};

const TILE: WissenTile = {
  tile: "t",
  monuments: [
    { id: "m120_100", kind: "Brunnen", name: "Gänsedieb", x: 120, y: 100 },
  ],
  buildings: [
    { id: "a", name: "Frauenkirche", wd: "Q1", x: 100, y: 100, z: 110 },
    { id: "b", wd: "Q1", x: 101, y: 100, z: 110 },
    { id: "c", addr: "Neumarkt 1", x: 150, y: 100, z: 112, h: 20 },
  ],
  bauten: {
    nutzungen: ["Kirche", "Wohngebäude"],
    // the church drawn in two buildings, the house, a shed far off
    nutzung: [0, 0, 1, -1],
    // rows in `buildings`: the church's two, the house
    dir: [0, 1, 2, -1],
    h: [910, 400, 200, 30],
    x: [100, 101, 150, 2000],
    y: [100, 100, 100, 2000],
  },
  trees: {
    arten: [
      ["Winter-Linde", "Tilia cordata"],
      ["Stiel-Eiche", "Quercus robur"],
    ],
    art: [0, 0, 1, -1],
    h: [120, 180, 250, 60],
    jahr: [1950, 0, 1780, 2001],
    x: [110, 130, 140, 900],
    y: [100, 100, 100, 900],
  },
  bridges: [
    { name: "Albertbrücke", kind: "road", length: 200, wd: "Q9", x: 300, y: 0 },
    { kind: "path", length: 30.2, x: 7000.4, y: 0 },
    {
      name: "Marienbrücke",
      kind: "road",
      length: 80,
      wd: "Q11",
      x: 8100,
      y: 0,
    },
  ],
  stops: [{ name: "Neumarkt", x: 160, y: 100 }],
};
// the bridge's other piece and the stop's other sign, on the next tile
const NEXT: WissenTile = {
  tile: "u",
  monuments: [],
  buildings: [],
  bridges: [
    // a piece without its item, near: the same bridge
    { name: "Albertbrücke", kind: "road", length: 120, x: 400, y: 0 },
    // another bridge of a common name, far off: one of its own
    { name: "Eisenbahnbrücke", kind: "rail", length: 80, x: 5000, y: 0 },
    { name: "Eisenbahnbrücke", kind: "rail", length: 90, x: 9000, y: 0 },
    // a nameless bridge on the seam: each tile holds it whole
    { kind: "path", length: 30.2, x: 7000, y: 0 },
    // a piece of a bridge's item that is longer but nameless
    { kind: "road", length: 900, wd: "Q11", x: 8000, y: 0 },
  ],
  stops: [{ name: "Neumarkt", x: 170, y: 110 }],
};

const K = {
  ...knowledgeOf(INDEX, [TILE, NEXT]),
  counted: countedOf([TILE, NEXT]),
};
const AROUND = { x: 120, y: 100, r: 100 };

test("a bridge or a stop across two tiles is counted once", () => {
  expect(K.counted.bridges.map((b) => b.name)).toEqual([
    "Albertbrücke",
    undefined,
    "Marienbrücke",
    "Eisenbahnbrücke",
    "Eisenbahnbrücke",
  ]);
  // the longer piece's axis, the shorter one's name
  expect(K.counted.bridges[2]).toMatchObject({ length: 900, wd: "Q11" });
  expect(K.counted.bridges[0]).toMatchObject({ length: 200, wd: "Q9" });
  expect(K.counted.stops).toHaveLength(1);
});

test("a count says how many, of what, where; a filter matches a species either way", () => {
  const trees = countIn(K, { kind: "baeume", area: AROUND });
  expect(trees.anzahl).toBe(3);
  expect(trees.umkreis_m).toBe(100);
  expect(trees.aufteilung).toEqual([
    { was: "Winter-Linde", anzahl: 2 },
    { was: "Stiel-Eiche", anzahl: 1 },
  ]);
  expect(
    countIn(K, { kind: "baeume", area: null, filter: "quercus" }).anzahl
  ).toBe(1);
  expect(countIn(K, { kind: "baeume", area: null }).gebiet).toContain(
    "ganze Stadtmodell"
  );
  expect(
    countIn(K, { kind: "baeume", area: null, higherThan: 15 }).anzahl
  ).toBe(2);
});

test("the buildings that draw a landmark count once, as the landmark", () => {
  const all = countIn(K, { kind: "gebaeude", area: null });
  expect(all.anzahl).toBe(3);
  const ranked = rankIn(K, {
    kind: "gebaeude",
    measure: "hoehe",
    area: null,
    count: 5,
  });
  expect(ranked.rangfolge).toEqual([
    {
      platz: 1,
      name: "Frauenkirche",
      wert: 94,
      id: "Q1",
      x: 100,
      y: 100,
      z: 110,
    },
    { platz: 2, name: "Neumarkt 1", wert: 20, id: "c", x: 150, y: 100, z: 112 },
    { platz: 3, name: "Gebäude", wert: 3, x: 2000, y: 2000 },
  ]);
});

test("the oldest first by the earliest year; unknown years left out; the other end", () => {
  const oldest = rankIn(K, {
    kind: "baeume",
    measure: "alter",
    area: null,
    count: 2,
  });
  expect(oldest.von_insgesamt).toBe(3);
  expect((oldest.rangfolge as { wert: number }[]).map((r) => r.wert)).toEqual([
    1780, 1950,
  ]);
  const youngest = rankIn(K, {
    kind: "baeume",
    measure: "alter",
    area: null,
    count: 1,
    reverse: true,
  });
  expect((youngest.rangfolge as { wert: number }[])[0].wert).toBe(2001);
  // a monument has no height: nothing to rank, and said so
  expect(
    rankIn(K, { kind: "denkmale", measure: "hoehe", area: null, count: 3 })
      .hinweis
  ).toBeString();
});

test("without the counted columns a count says it can't", () => {
  const bare = knowledgeOf(INDEX, [TILE]);
  expect(countIn(bare, { kind: "baeume", area: null }).fehler).toBeString();
  // landmarks and monuments come from the directory: still countable
  expect(countIn(bare, { kind: "denkmale", area: null }).anzahl).toBe(1);
});

test("a measurement: distance, bearing, walk, heights where both are known", () => {
  const m = measure(K, { name: "Frauenkirche" }, { id: "c" }, null);
  expect(m.abstand_m).toBe(50);
  expect(m.richtung_grad).toBe(90);
  expect(m.himmelsrichtung).toBe("Osten");
  expect(m.grund_unterschied_m).toBe(2);
  expect(m.spitzen_unterschied_m).toBe(-72);
  // from the visitor, to a stop by its name
  const walk = measure(K, undefined, { name: "Neumarkt" }, { x: 165, y: 0 });
  expect(walk.abstand_m).toBe(100);
  expect(walk.himmelsrichtung).toBe("Norden");
  expect(walk.grund_unterschied_m).toBeUndefined();
  expect(
    measure(K, { x: 0, y: 0 }, { name: "Atlantis" }, null).fehler
  ).toContain("Atlantis");
});
