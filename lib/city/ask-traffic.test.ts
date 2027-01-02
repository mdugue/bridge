import { expect, test } from "bun:test";
import { knowledgeOf } from "./ask-knowledge";
import { trafficIn, trafficOf, trafficSources } from "./ask-traffic";
import type { TrafficAsk } from "./ask-traffic";
import type { TrafficFeature } from "./features";
import type { StadtwissenIndex, WissenTile } from "./stadtwissen";
import type { TramStopsFile } from "./tram-stops-file";
import type { TramTimetable } from "./tram-timetable";

const INDEX: StadtwissenIndex = {
  epsg: 25_833,
  landmarks: [],
  site: "dresden",
  sources: {},
  tiles: [],
};
const TILE: WissenTile = {
  buildings: [{ addr: "Nebenweg 12a", id: "a", x: 500, y: 1010, z: 110 }],
  monuments: [],
  tile: "t",
};

/** A section counted along y = `y`, 200 m long from x = `x`. */
const section = (
  x: number,
  y: number,
  p: NonNullable<TrafficFeature["properties"]>
): TrafficFeature => ({
  geometry: {
    coordinates: [
      [x, y],
      [x + 200, y],
    ],
    type: "LineString",
  },
  properties: p,
});

const ROADS = {
  attribution: "Verkehrsmengen © Stadt (dl-de/by-2-0)",
  features: [
    // one street in two sections: the busier one stands for it
    section(0, 50, { m: "man", n: "Uferstraße", t: 9000, y: 2019 }),
    section(200, 50, {
      b: 6000,
      f: 18_000,
      hb: 0.1,
      hf: 0.02,
      m: "loop",
      n: "Uferstraße",
      t: 24_000,
      y: 2025,
    }),
    section(0, -100, { m: "estimate", n: "Querallee", t: 12_000, y: 2030 }),
    // the source names no street: the nearest address does
    section(400, 1000, { m: "census", t: 30_000, y: 2019 }),
  ],
};

// line 11 along y = 0: the west stop, the middle, the east stop; it runs on
// to a terminus off the site, its way back ends at the west stop
const TRAMS: TramTimetable = {
  agencies: ["VVO"],
  attribution: "Fahrplan: DELFI e.V. (CC BY 4.0); Gleise © OSM (ODbL)",
  crs: { properties: { name: "urn:ogc:def:crs:EPSG::25833" }, type: "name" },
  days: {
    saturday: { date: "2026-10-03", trips: [] },
    sunday: { date: "2026-10-04", trips: [[0, 300]] },
    weekday: {
      date: "2026-10-06",
      trips: [
        [0, 28_800],
        [1, 29_100],
        [0, 86_340],
      ],
    },
  },
  patterns: [
    {
      at: [0, 400, 1000],
      bridge: [],
      coords: [
        [0, 0],
        [1000, 0],
      ],
      route: 0,
    },
    {
      at: [0, 1000],
      bridge: [],
      coords: [
        [1000, 4],
        [0, 4],
      ],
      route: 0,
    },
  ],
  profiles: [
    { pattern: 0, t: [0, 0, 60, 80, 200, 200] },
    { pattern: 1, t: [0, 0, 180, 180] },
  ],
  routeAgency: [0],
  routes: ["11"],
};
const NAMES: TramStopsFile = {
  attribution: "",
  patterns: [
    [3, 2, 1],
    [1, 3],
  ],
  stops: [
    "DD Betriebshof Nord",
    "Dresden Ostplatz",
    "Dresden Mitte",
    "Dresden Westplatz",
    "Dresden Bühlau",
  ],
  towards: [4, 3],
};

const K = {
  ...knowledgeOf(INDEX, [TILE]),
  traffic: trafficOf({
    roads: [ROADS],
    site: "dresden",
    tramStops: NAMES,
    trams: TRAMS,
  }),
};
const ask = (a: Partial<TrafficAsk>) =>
  trafficIn(K, {
    area: { r: 300, x: 0, y: 0 },
    // a Monday
    at: new Date(2026, 9, 5, 8, 0),
    count: 5,
    kind: "kfz",
    today: new Date(2027, 0, 2),
    ...a,
  });

/** The estimate for the busiest street's hour. */
const hour = (at: Date) =>
  (ask({ at }).strassen as { kfz_in_der_stunde_geschaetzt: number }[])[0]
    .kfz_in_der_stunde_geschaetzt;

/** A Monday's minute. */
const at = (h: number, m: number) => new Date(2026, 9, 5, h, m);
/** The first stop's departures. */
const of = (name: string, when: Date) =>
  (
    ask({ at: when, kind: "strassenbahn", name }).haltestellen as {
      abfahrten: object[];
    }[]
  )[0].abfahrten;

test("the busiest streets, each once by its busiest section, with the count's year and way", () => {
  const r = ask({});
  expect(r.strassen).toMatchObject([
    {
      kfz_am_tag: 24_000,
      name: "Uferstraße",
      platz: 1,
      // 18 000 at 2 % and 6 000 at 10 %
      schwerverkehr_prozent: 4,
      zaehljahr: 2025,
      zaehlweise: "Induktionsschleife, Jahresmittel",
    },
    { kfz_am_tag: 12_000, name: "Querallee", platz: 2 },
  ]);
  // a count from a year to come keeps its number, not its year
  expect((r.strassen as object[])[1]).not.toHaveProperty("zaehljahr");
  expect(r.gilt_fuer).toBe("Montag, 08:00 Uhr");
  expect(r.quelle).toBe("Verkehrsmengen, Stadt");
});

test("the hour is estimated from the day's curve: a working morning above a Sunday's", () => {
  expect(hour(new Date(2026, 9, 5, 8, 0))).toBe(1550);
  expect(hour(new Date(2026, 9, 4, 8, 0))).toBeLessThan(600);
});

test("an empty neighbourhood names the nearest counted streets beyond it", () => {
  const r = ask({ area: { r: 10, x: 0, y: 0 } });
  expect(r.strassen).toEqual([]);
  expect(r.naechste_ausserhalb).toMatchObject([
    { abstand: 50, name: "Uferstraße" },
    { abstand: 100, name: "Querallee" },
    { name: "Nebenweg" },
  ]);
});

test("a nameless count takes the nearest address's street and says so; a name is found anywhere", () => {
  const [s] = ask({ name: "nebenweg" }).strassen as Record<string, unknown>[];
  expect(s).toMatchObject({ kfz_am_tag: 30_000, name: "Nebenweg" });
  expect(s.name_nach).toBeDefined();
  expect(ask({ area: null, name: "Gibtsnicht" }).strassen).toEqual([]);
});

test("the trams under way, where they go and what stops next", () => {
  // 08:02:00: the first trip between the middle stop and the east one
  const r = ask({
    area: { r: 1000, x: 0, y: 0 },
    at: new Date(2026, 9, 5, 8, 2),
    kind: "strassenbahn",
  });
  expect(r.bahnen_unterwegs).toBe(1);
  expect(r.bahnen).toMatchObject([
    {
      fahrtrichtung: "Osten",
      linie: "11",
      naechster_halt: "Ostplatz",
      ziel: "Bühlau",
    },
  ]);
  expect(r.hinweis).toContain("keine Live-Positionen");
});

test("a stop's next departures: on past the last stop here, none of a trip that ends there", () => {
  expect(of("Westplatz", at(8, 0))).toEqual([
    {
      in_min: 0,
      linie: "11",
      naechster_halt: "Mitte",
      um: "08:00",
      ziel: "Bühlau",
    },
  ]);
  // the site's last stop is not the line's
  expect(of("Ostplatz", at(8, 0))).toEqual([
    { in_min: 3, linie: "11", um: "08:03", ziel: "Bühlau" },
    {
      in_min: 5,
      linie: "11",
      naechster_halt: "Westplatz",
      um: "08:05",
      ziel: "Westplatz",
    },
  ]);
  // a trip of the evening before leaves after midnight (Tuesday 00:00)
  expect(of("Mitte", new Date(2026, 9, 6, 0, 0))).toMatchObject([
    { in_min: 0, um: "00:00" },
  ]);
  // and before midnight the next day's is announced (Saturday 23:58)
  expect(of("Westplatz", new Date(2026, 9, 3, 23, 58))).toMatchObject([
    { in_min: 7, um: "00:05" },
  ]);
});

test("a line by its number reaches past the radius; an unknown name is said to be unknown", () => {
  const near = { r: 10, x: 0, y: 900 };
  const r = ask({
    area: near,
    at: new Date(2026, 9, 5, 8, 2),
    kind: "strassenbahn",
    name: "Linie 11",
  });
  expect(r.bahnen_unterwegs).toBe(1);
  // a stop asked from nowhere is its own middle
  const stop = ask({
    area: null,
    at: new Date(2026, 9, 5, 8, 1),
    kind: "strassenbahn",
    name: "Mitte",
  });
  expect(stop.bahnen).toMatchObject([{ haelt_an: "Mitte", abstand: 0 }]);
  expect(ask({ kind: "strassenbahn", name: "Linie 99" })).toHaveProperty(
    "fehler"
  );
});

test("a city without counts or trams says so", () => {
  const bare = { ...K, traffic: trafficOf({ roads: [], site: "dresden" }) };
  const empty: TrafficAsk = {
    area: null,
    at: new Date(2026, 9, 5),
    count: 5,
    kind: "kfz",
    today: new Date(2027, 0, 2),
  };
  expect(trafficIn(bare, empty)).toHaveProperty("fehler");
  expect(trafficIn(bare, { ...empty, kind: "strassenbahn" })).toHaveProperty(
    "fehler"
  );
  expect(trafficSources(bare.traffic)).toEqual([]);
  expect(trafficSources(K.traffic).map((s) => s.quelle)).toEqual([
    "Verkehrsmengen, Stadt",
    "Fahrplan: DELFI e.V.",
  ]);
});

test("nameless streets stay apart, a one-sided count says so, a road's number is found in any spelling", () => {
  const roads = {
    features: [
      section(0, 5000, { t: 60_000 }),
      section(0, 5200, { t: 50_000 }),
      section(0, 5400, { f: 700, n: "B 101", t: 700 }),
    ],
  };
  const k = { ...K, traffic: trafficOf({ roads: [roads], site: "meissen" }) };
  const look = (a: Partial<TrafficAsk>) =>
    trafficIn(k, {
      area: { r: 1000, x: 0, y: 5200 },
      at: new Date(2026, 9, 5, 8, 0),
      count: 5,
      kind: "kfz",
      today: new Date(2026, 9, 5),
      ...a,
    });
  expect(look({}).strassen_gezaehlt).toBe(3);
  const byNumber = look({ name: "B101" });
  expect(byNumber.strassen).toMatchObject([
    {
      name: "B 101",
      richtungen: "nur eine gezählt (Einbahnstraße oder einseitige Zählung)",
    },
  ]);
  // found by name in the whole model, so no radius is claimed
  expect(byNumber).not.toHaveProperty("umkreis_m");
});

test("a stop is one whatever its platforms, and a trip of two lines runs as both", () => {
  const tt: TramTimetable = {
    ...TRAMS,
    days: {
      ...TRAMS.days,
      weekday: { date: "2026-10-06", trips: [[0, 28_800]] },
    },
    patterns: [
      {
        at: [0, 200, 1000],
        bridge: [],
        coords: [
          [0, 0],
          [1000, 0],
        ],
        route: 0,
      },
    ],
    profiles: [{ pattern: 0, t: [0, 0, 60, 80, 200, 200] }],
    routes: ["20/29"],
  };
  const names: TramStopsFile = {
    attribution: "",
    patterns: [[0, 1, 2]],
    stops: [
      "Hauptbahnhof (Steig A)",
      "Hauptbahnhof (Steig B)",
      "Ullersdorfer Pl",
    ],
    towards: [2],
  };
  const k = {
    ...K,
    traffic: trafficOf({
      roads: [],
      site: "leipzig",
      tramStops: names,
      trams: tt,
    }),
  };
  const look = (name: string) =>
    trafficIn(k, {
      area: { r: 300, x: 0, y: 2000 },
      at: new Date(2026, 9, 5, 8, 0),
      count: 5,
      kind: "strassenbahn",
      name,
      today: new Date(2026, 9, 5),
    });
  // it leaves for good from the second platform
  expect(look("Hauptbahnhof Leipzig")).toMatchObject({
    bahnen: [{ haelt_an: "Hauptbahnhof", naechster_halt: "Ullersdorfer Pl" }],
    haltestellen: [
      {
        abfahrten: [{ naechster_halt: "Ullersdorfer Pl", um: "08:01" }],
        abstand: 0,
        name: "Hauptbahnhof",
      },
    ],
  });
  expect(look("Ullersdorfer Platz").haltestellen).toMatchObject([
    { name: "Ullersdorfer Pl" },
  ]);
  expect(look("Linie 29").bahnen).toMatchObject([{ linie: "20/29" }]);
  expect(look("Leipzig")).toHaveProperty("fehler");
});

test("the line, the road and the stop asked for are the ones answered", () => {
  const now = new Date(2026, 9, 5, 8, 1);
  const tram = { at: now, kind: "strassenbahn" } as const;
  for (const name of [
    "Straßenbahn Linie 11",
    "Straßenbahnlinie 11",
    "Tram 11",
  ]) {
    expect(ask({ ...tram, name }).bahnen).toMatchObject([{ linie: "11" }]);
  }
  expect(
    ask({ ...tram, name: "Haltestelle Mitte" }).haltestellen
  ).toMatchObject([{ name: "Mitte" }]);
  // named whole before one that only begins so, however near
  const names = {
    ...NAMES,
    stops: NAMES.stops.with(3, "Dresden Mitte Nord"),
  };
  const near = {
    ...K,
    traffic: trafficOf({
      roads: [
        {
          features: [
            section(0, 0, { n: "S 82", t: 900 }),
            section(0, 0, { n: "S 8", t: 800 }),
            section(0, 0, { n: "S 1", t: 700 }),
          ],
        },
      ],
      site: "dresden",
      tramStops: names,
      trams: TRAMS,
    }),
  };
  const look = (a: Partial<TrafficAsk>) =>
    trafficIn(near, {
      area: { r: 300, x: 0, y: 0 },
      at: now,
      count: 5,
      kind: "kfz",
      today: now,
      ...a,
    });
  expect(
    look({ kind: "strassenbahn", name: "Mitte" }).haltestellen
  ).toMatchObject([{ name: "Mitte" }, { name: "Mitte Nord" }]);
  expect(look({ name: "S 8" }).strassen).toMatchObject([{ name: "S 8" }]);
});

test("a street with a number in its name keeps it when an address names the section", () => {
  const [house] = K.buildings;
  const k = {
    ...K,
    buildings: [{ ...house, addr: "Straße des 17. Juni 135", x: 100, y: 0 }],
    traffic: trafficOf({
      roads: [{ features: [section(0, 0, { t: 900 })] }],
      site: "hamburg",
    }),
  };
  const r = trafficIn(k, {
    area: null,
    at: new Date(2026, 9, 5),
    count: 5,
    kind: "kfz",
    today: new Date(2026, 9, 5),
  });
  expect(r.strassen).toMatchObject([{ name: "Straße des 17. Juni" }]);
});

test("a tram says where it is apart from where it runs, and the nearest beyond the radius is told", () => {
  const r = ask({ area: { r: 300, x: 0, y: -1000 }, kind: "strassenbahn" });
  expect(r.bahnen).toEqual([]);
  expect(r.naechste_ausserhalb).toMatchObject({
    abstand: 1000,
    fahrtrichtung: "Osten",
    liegt: "im Norden",
  });
});
