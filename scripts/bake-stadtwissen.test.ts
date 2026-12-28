import { expect, test } from "bun:test";
import {
  monumentsOf,
  stadtwissenIndex,
  stadtwissenTile,
} from "./bake-stadtwissen";

const city = {
  CityObjects: {
    // a landmark: unnamed in OSM, its part taller than itself
    kirche: {
      type: "Building",
      attributes: { function: "31001_3040", roofType: "3100" },
      children: ["kirche-turm"],
      geographicalExtent: [100, 200, 110, 140, 260, 150],
    },
    "kirche-turm": {
      type: "BuildingPart",
      attributes: { measuredHeight: 91.2 },
      parents: ["kirche"],
    },
    // named and addressed through its part's OSM row
    haus: {
      type: "Building",
      attributes: { function: "31001_1000", measuredHeight: 14.04 },
      children: ["haus-1"],
      geographicalExtent: [0, 0, 112, 10, 10, 126],
    },
    "haus-1": { type: "BuildingPart", parents: ["haus"] },
    // nobody names it: not in the directory
    schuppen: {
      type: "Building",
      attributes: { measuredHeight: 3 },
      geographicalExtent: [50, 50, 110, 52, 52, 113],
    },
  },
};

test("a tile's directory: named, addressed, listed and landmark Buildings", () => {
  const tile = stadtwissenTile({
    tile: "t",
    city,
    osm: {
      "haus-1": { name: "Kügelgenhaus", addr: "Hauptstraße 13", levels: 4 },
      haus: { heritage: 1, shop: 1 },
    },
    landmarks: {
      landmarks: [
        {
          id: "Q1",
          name: "Kirche",
          links: 30,
          objects: ["kirche-turm"],
          x: 120,
          y: 230,
        },
      ],
    },
    monuments: {
      features: [
        {
          geometry: { type: "Point", coordinates: [10.4, 20.6] },
          properties: { name: "Brunnen", kind: "fountain" },
        },
        {
          geometry: { type: "Point", coordinates: [30, 40] },
          properties: {
            name: "Reiter",
            kind: "statue",
            material: "Bronze",
            materialWikidata: "Q2",
            wikidata: "Q3",
          },
        },
        {
          geometry: { type: "Point", coordinates: [11, 21] },
          properties: { kind: "stone" },
        },
      ],
    },
  });
  expect(tile.buildings).toEqual([
    {
      id: "haus",
      name: "Kügelgenhaus",
      addr: "Hauptstraße 13",
      x: 5,
      y: 5,
      z: 112,
      h: 14,
      r: 7.1,
      use: "Wohngebäude",
      levels: 4,
      heritage: true,
      shop: true,
    },
    {
      id: "kirche",
      x: 120,
      y: 230,
      z: 110,
      h: 91.2,
      r: 36.1,
      use: "Gebäude für religiöse Zwecke",
      roof: "Satteldach",
      wd: "Q1",
    },
  ]);
  expect(tile.monuments).toEqual([
    { id: "m10_21", name: "Brunnen", kind: "fountain", x: 10.4, y: 20.6 },
    {
      id: "m30_40",
      name: "Reiter",
      kind: "statue",
      material: "Bronze",
      materialWd: "Q2",
      wd: "Q3",
      x: 30,
      y: 40,
    },
  ]);
});

test("every Building counts, named or not, as columns; nothing to count is empty", () => {
  const tile = stadtwissenTile({ tile: "t", city, osm: {} });
  expect(tile.bauten).toEqual({
    nutzungen: ["Gebäude für religiöse Zwecke", "Wohngebäude"],
    nutzung: [0, 1, -1],
    h: [912, 140, 30],
    x: [120, 5, 51],
    y: [230, 5, 51],
    // the church is in the directory as a landmark's, the others unnamed
    dir: [-1, -1, -1],
  });
  expect(tile.trees).toEqual({
    arten: [],
    art: [],
    h: [],
    jahr: [],
    x: [],
    y: [],
  });
  expect(tile.bridges).toEqual([]);
  expect(tile.stops).toEqual([]);
});

test("trees take their species and measured heights from the facts' rows; bridges their middle and length; stops their signs' middle", () => {
  const tile = stadtwissenTile({
    tile: "t",
    city: { CityObjects: {} },
    osm: {},
    trees: {
      features: [
        {
          geometry: { type: "Point", coordinates: [10.4, 20.6] },
          properties: { h: 12.34, d: 6, a: 0, l: "d", y: 1890 },
        },
        {
          geometry: { type: "Point", coordinates: [30, 40] },
          properties: { h: 8, d: 4, a: 0, l: "d" },
        },
      ],
    },
    // the second tree's height is the tile's statistics, not measured
    treeFacts: {
      names: [["Winter-Linde", "Tilia cordata"]],
      name: [0, -1],
      known: [1, 0],
    },
    bridges: {
      features: [
        {
          properties: {
            name: "Albertbrücke",
            kind: "road",
            wikidata: "Q9",
            axis: [
              [0, 0],
              [300, 0],
              [300, 100],
            ],
            water: [[50, 250]],
          },
        },
        { properties: { kind: "path" } },
      ],
    },
    tram: {
      features: [
        {
          geometry: { type: "Point", coordinates: [0, 0] },
          properties: { k: "stop", name: "Sachsenallee" },
        },
        {
          geometry: { type: "Point", coordinates: [20, 10] },
          properties: { k: "stop", name: "Sachsenallee" },
        },
        {
          geometry: { type: "Point", coordinates: [5, 5] },
          properties: { k: "pole" },
        },
        // another stop of the name, far off: a stop of its own
        {
          geometry: { type: "Point", coordinates: [2000, 0] },
          properties: { k: "stop", name: "Sachsenallee" },
        },
      ],
    },
  });
  expect(tile.trees).toEqual({
    arten: [["Winter-Linde", "Tilia cordata"]],
    art: [0, -1],
    h: [123, 0],
    jahr: [1890, 0],
    x: [10, 30],
    y: [21, 40],
  });
  expect(tile.bridges).toEqual([
    {
      name: "Albertbrücke",
      kind: "road",
      length: 400,
      x: 200,
      y: 0,
      water: 200,
      wd: "Q9",
    },
  ]);
  expect(tile.stops).toEqual([
    { name: "Sachsenallee", x: 10, y: 5 },
    { name: "Sachsenallee", x: 2000, y: 0 },
  ]);
});

test("without a geographicalExtent the box comes from its and its parts' vertices", () => {
  // Hamburg's files: integer vertices under a transform, no extents
  const tile = stadtwissenTile({
    tile: "t",
    city: {
      transform: { scale: [0.01, 0.01, 0.01], translate: [1000, 2000, 0] },
      vertices: [
        [0, 0, 1000],
        [2000, 1000, 1000],
        [1000, 500, 2800],
      ],
      CityObjects: {
        haus: {
          type: "Building",
          children: ["haus-1"],
          geometry: [{ boundaries: [[[[0, 1]]]] }],
        },
        "haus-1": {
          type: "BuildingPart",
          parents: ["haus"],
          geometry: [{ boundaries: [[[[2]]]] }],
        },
      },
    },
    osm: { haus: { name: "Speicher" } },
  });
  expect(tile.buildings).toEqual([
    { id: "haus", name: "Speicher", r: 11.2, x: 1010, y: 2005, z: 10, h: 18 },
  ]);
});

const entry = (id: string, links: number) => ({
  id,
  name: id,
  links,
  objects: [],
  x: 0,
  y: 0,
  h: 10,
});

test("the index lists each landmark once, most notable first, with its facts", () => {
  const index = stadtwissenIndex({
    site: "probe",
    epsg: 25_833,
    tiles: [{ id: "a", file: "stadtwissen_a.json" }],
    sources: {},
    landmarks: [
      { tile: "a", file: { landmarks: [entry("Q1", 5), entry("Q2", 9)] } },
      { tile: "b", file: { landmarks: [entry("Q1", 5)] } },
    ],
    wikidata: {
      attribution: "Wikidata, CC0",
      retrieved: "2026-10-29",
      entities: { Q2: { label: "Zwei", claims: {} } },
    },
  });
  expect(index.landmarks.map((l) => [l.id, l.tile, l.facts?.label])).toEqual([
    ["Q2", "a", "Zwei"],
    ["Q1", "a", undefined],
  ]);
});

const plaque = (name: string) => ({
  geometry: {
    type: "Point" as const,
    coordinates: [411_000.2, 5_656_000.4] as [number, number],
  },
  properties: { name, kind: "stone" as const },
});

const ids = (names: string[]) =>
  monumentsOf({ features: names.map(plaque) }).map((m) => [m.id, m.name]);

test("monuments in one metre keep their ids by name, whatever the order", () => {
  const square = {
    geometry: {
      type: "Polygon" as const,
      // closed on its first corner: the centre, not pulled towards it
      coordinates: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
      ] as [number, number][][],
    },
    properties: { name: "Sockel", kind: "column" as const },
  };
  expect(ids(["Bach", "Arndt"])).toEqual([
    ["m411000_5656000", "Arndt"],
    ["m411000_5656000_2", "Bach"],
  ]);
  expect(ids(["Arndt", "Bach"])).toEqual(ids(["Bach", "Arndt"]));
  expect(monumentsOf({ features: [square] })[0].id).toBe("m5_5");
});
