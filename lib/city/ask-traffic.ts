/**
 * *Frag die Stadt*'s traffic tool (ADR 0056): `verkehr` answered from the
 * counted motor traffic (vehicles a day per road section,
 * pipeline/bake/traffic.py) and the trams' timetable
 * (pipeline/bake/transit.py) — the two data layers the viewer draws, said
 * in numbers. What is counted and what is worked out stay apart: a day's
 * count has its year and method, the hour's share of it is an estimate by
 * the layer's own curve (traffic-hours.ts), a tram stands where the
 * timetable puts it, not where it is. Each result names its source. Pure:
 * the route reads the files (`trafficOf`) and hands them in. No THREE, no
 * DOM.
 */
import type { Knowledge } from "./ask-knowledge";
import { areaLine } from "./ask-measure";
import type { CountArea } from "./ask-measure";
import { TRAFFIC_RADIUS } from "./ask-tools";
import type { TrafficKind } from "./ask-tools";
import { towardCompass } from "./compass";
import type {
  FeatureCollection,
  TrafficFeature,
  TrafficMethod,
} from "./features";
import { hourEstimate, TRAFFIC_METHODS } from "./inquiry-traffic";
import * as PMath from "./portable-math";
import type { Point2 } from "./polyline";
import { segmentDistance2 } from "./small-buildings";
import { foldName } from "./stadtwissen";
import { trafficFactor } from "./traffic-hours";
import {
  DAY_SECONDS,
  dayKindOf,
  measurePattern,
  pointAlong,
  previousDayKind,
  runningTrams,
  secondsOfDay,
} from "./tram-timetable";
import type {
  MeasuredPattern,
  TramDayKind,
  TramTimetable,
} from "./tram-timetable";
import type { TramStopsFile } from "./tram-stops-file";

/** A tile's counted sections as the build publishes them, with whom to
 *  credit. */
export type TrafficFile = FeatureCollection<TrafficFeature> & {
  attribution?: string;
};

/** One counted section, as the tool reads it. */
interface Road {
  /** vehicles a day, both directions */
  day: number;
  /** the share of lorries and buses (0–1), where it was counted */
  heavy?: number;
  line: Point2[];
  method?: TrafficMethod;
  /** only one direction was counted: a one-way street, or one side */
  oneWay: boolean;
  /** the street, where the source names it */
  name?: string;
  year?: number;
}

/** A stop of the timetable: its platforms, and which patterns call. */
interface TramStop {
  calls: { pattern: number; stop: number }[];
  name: string;
  platforms: { x: number; y: number }[];
}

interface Trams {
  /** per profile, where its trips end */
  ends: string[];
  patterns: MeasuredPattern[];
  /** per pattern, its stops' names */
  stopNames: string[][];
  stops: TramStop[];
  tt: TramTimetable;
}

/** What the tool reads, from the published files. */
export interface TrafficKnowledge {
  roads: Road[];
  roadsCredit?: string;
  /** the site's id ("leipzig"): a visitor may name the town along with a
   *  street or a stop */
  site: string;
  trams?: Trams;
}

/** A platform at a stop's end: "Hauptbahnhof (Steig A)", "Hauptbahnhof,
 *  Westseite (St.F)", "Meusdorf (B)". */
const PLATFORM = /\s*\((?:(?:Steig|St\.)\s*[^()]*|\p{Lu})\)$/u;

/** A stop's name as an answer says it: without the platform, and without
 *  the town the feed writes round it ("Dresden Postplatz", "DD Betriebshof
 *  …" where the name is long, "Leipzig, Meusdorf"). */
function spoken(full: string, site: string): string {
  const town = (word: string) => foldName(word) === site;
  return full
    .replace(PLATFORM, "")
    .replace(/^(?<first>[^\s,]+),? (?=\S)/u, (cut, first: string) =>
      town(first) || (first === "DD" && site === "dresden") ? "" : cut
    )
    .replace(/, (?<last>[^\s,]+)$/u, (cut, last: string) =>
      town(last) ? "" : cut
    );
}

function tramsOf(tt: TramTimetable, names: TramStopsFile, site: string): Trams {
  const called = names.stops.map((name) => spoken(name, site));
  const patterns = tt.patterns.map(measurePattern);
  const stopNames = names.patterns.map((stops) => stops.map((i) => called[i]));
  const byName = new Map<string, TramStop>();
  for (const [pattern, p] of patterns.entries()) {
    for (const [stop, at] of p.at.entries()) {
      const name = stopNames[pattern][stop];
      const { x, y } = pointAlong(p, at);
      const known = byName.get(name) ?? { calls: [], name, platforms: [] };
      known.calls.push({ pattern, stop });
      known.platforms.push({ x, y });
      byName.set(name, known);
    }
  }
  return {
    ends: names.towards.map((i) => called[i]),
    patterns,
    stopNames,
    stops: [...byName.values()],
    tt,
  };
}

/** The heavy share of a section's whole traffic: its directions' shares,
 *  by their vehicles. */
function heavyShare(
  p: NonNullable<TrafficFeature["properties"]>
): number | undefined {
  const f = p.hf === undefined ? 0 : (p.f ?? 0);
  const b = p.hb === undefined ? 0 : (p.b ?? 0);
  return f + b > 0 ? (f * (p.hf ?? 0) + b * (p.hb ?? 0)) / (f + b) : undefined;
}

/** The tool's knowledge from a site's published files; the timetable
 *  needs both of its files. */
export function trafficOf(files: {
  roads: readonly TrafficFile[];
  site: string;
  tramStops?: TramStopsFile;
  trams?: TramTimetable;
}): TrafficKnowledge {
  const credit = files.roads.find((f) => f.attribution)?.attribution;
  return {
    site: files.site,
    roads: files.roads.flatMap((file) =>
      (file.features ?? []).flatMap((f): Road[] => {
        const p = f.properties;
        return p
          ? [
              {
                day: p.t,
                heavy: heavyShare(p),
                line: f.geometry.coordinates,
                method: p.m,
                name: p.n,
                oneWay: (p.f === undefined) !== (p.b === undefined),
                year: p.y,
              },
            ]
          : [];
      })
    ),
    ...(credit ? { roadsCredit: credit } : {}),
    ...(files.trams && files.tramStops
      ? { trams: tramsOf(files.trams, files.tramStops, files.site) }
      : {}),
  };
}

/** What `verkehr` is asked. */
export interface TrafficAsk {
  area: CountArea;
  /** the scene's wall clock: a date whose local reading is the city's */
  at: Date;
  /** how many streets or trams (1–10) */
  count: number;
  kind: TrafficKind;
  /** a street, a tram line or a stop */
  name?: string;
  /** the real day: no count is from a year to come */
  today: Date;
}

type Result = Record<string, unknown>;

const WEEKDAY = new Intl.DateTimeFormat("de-DE", { weekday: "long" });

const clock = (seconds: number) => {
  const m = Math.floor(seconds / 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** A credit as a source: "Verkehrsmengen, Landeshauptstadt Dresden" of
 *  "Verkehrsmengen © Landeshauptstadt Dresden (dl-de/by-2-0)". */
const sourceOf = (credit: string) =>
  credit
    .split(";")[0]
    .replace(/\s*\([^()]*\)\s*$/u, "")
    .replace(/\s*©\s*/u, ", ");

/** The traffic's rows for `quellen`. */
export function trafficSources(t: TrafficKnowledge): Record<string, string>[] {
  return [t.roadsCredit, t.trams?.tt.attribution].flatMap((credit) =>
    credit ? [{ quelle: sourceOf(credit), vermerk: credit }] : []
  );
}

/** Where the answer looked, and when; `everywhere`: a name was looked for
 *  past the radius, the middle only measures the distances. */
const askedLines = (ask: TrafficAsk, everywhere: boolean): Result => ({
  was: ask.kind,
  ...(ask.name ? { name_gesucht: ask.name } : {}),
  ...(ask.area && everywhere
    ? {
        mitte: areaLine(ask.area).mitte,
        gesucht_in: "das ganze Stadtmodell",
      }
    : areaLine(ask.area)),
  gilt_fuer: `${WEEKDAY.format(ask.at)}, ${clock(secondsOfDay(ask.at))} Uhr`,
});

/** The feed's and the register's short forms, folded. */
const SHORT: Record<string, string> = {
  bf: "bahnhof",
  hbf: "hauptbahnhof",
  krhs: "krankenhaus",
  pl: "platz",
  sankt: "st",
};

/** A name's words to compare by: folded, the short forms written out, a
 *  road's number joined to its letter ("B 101" is "b101"). */
const wordsOf = (name: string): string[] =>
  foldName(name)
    .replaceAll(/\b(?<road>[a-z]) (?<n>\d)/gu, "$<road>$<n>")
    .split(" ")
    .filter(Boolean)
    .map((w) => SHORT[w] ?? w.replace(/str$/u, "strasse"));

/** The words a name is asked by: without the town's, and without what it
 *  is ("Haltestelle Postplatz"). */
const askedWords = (query: string, site: string): string[] =>
  wordsOf(query).filter((w) => w !== site && !w.endsWith("haltestelle"));

/** Whether every word asked begins a word of the name ("Carola" finds
 *  "Carolabrücke"), a number being whole ("S 8" is not "S 82"); no word
 *  asked finds nothing. */
function named(name: string, words: readonly string[]): boolean {
  const hay = wordsOf(name);
  return (
    words.length > 0 &&
    words.every((w) =>
      hay.some((h) => (/\d/u.test(w) ? h === w : h.startsWith(w)))
    )
  );
}

// --- motor traffic ------------------------------------------------------------

/** How far an address may stand from a nameless section to name its
 *  street (m). */
const ADDRESS_M = 80;

interface Street extends Road {
  /** its distance from the middle asked (m) */
  d?: number;
  /** its name is the nearest address's, not the count's */
  guessed?: boolean;
  /** what sections of one street share: its name, or its own number where
   *  nothing names it */
  key: string;
  label: string;
  x: number;
  y: number;
}

/** How far a line passes from a point (m). */
function lineDistance(line: readonly Point2[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1], line[i]];
    best = Math.min(best, segmentDistance2(x, y, a[0], a[1], b[0], b[1]));
  }
  return Math.sqrt(best);
}

/** The point halfway along a line. */
function middle(line: Point2[]): { x: number; y: number } {
  const p = measurePattern({ at: [], bridge: [], coords: line, route: 0 });
  return pointAlong(p, (p.dist.at(-1) ?? 0) / 2);
}

/** The street of the address nearest a point ("Augustusstraße" of
 *  "Augustusstraße 1", "Straße des 17. Juni" of "… 135"). */
function streetAt(k: Knowledge, x: number, y: number): string | undefined {
  let best = ADDRESS_M;
  let street: string | undefined;
  for (const b of k.buildings) {
    const d = b.addr ? PMath.hypot(b.x - x, b.y - y) : Infinity;
    if (d < best) {
      best = d;
      street = b.addr?.replace(/\s+\d+(?![\d.]).*$/u, "");
    }
  }
  return street;
}

/** Each site's sections with their place and name, built on first ask. */
const STREETS = new WeakMap<Knowledge, Street[]>();

function streetsOf(k: Knowledge, t: TrafficKnowledge): Street[] {
  let all = STREETS.get(k);
  if (!all) {
    all = t.roads.map((road, i) => {
      const { x, y } = middle(road.line);
      const near = road.name ? undefined : streetAt(k, x, y);
      return {
        ...road,
        guessed: near !== undefined,
        key: road.name ?? near ?? `#${i}`,
        label: road.name ?? near ?? "Straße ohne Namen",
        x,
        y,
      };
    });
    STREETS.set(k, all);
  }
  return all;
}

/** One entry per street: its first section in the order given. */
function onePerStreet(sections: readonly Street[]): Street[] {
  const byKey = new Map<string, Street>();
  for (const s of sections) {
    if (!byKey.has(s.key)) {
      byKey.set(s.key, s);
    }
  }
  return [...byKey.values()];
}

/** How many streets beyond the radius an empty one is answered with. */
const BEYOND = 3;

const streetOut = (s: Street, { at, today }: TrafficAsk): Result => ({
  name: s.label,
  ...(s.guessed
    ? { name_nach: "nächste Adresse, die Zählung nennt keinen" }
    : {}),
  kfz_am_tag: s.day,
  ...(s.oneWay
    ? { richtungen: "nur eine gezählt (Einbahnstraße oder einseitige Zählung)" }
    : {}),
  kfz_in_der_stunde_geschaetzt: hourEstimate(s.day, trafficFactor(at)),
  ...(s.heavy === undefined
    ? {}
    : { schwerverkehr_prozent: Math.round(s.heavy * 100) }),
  // a year to come is the register's slip, not a count
  ...(s.year === undefined || s.year > today.getFullYear()
    ? {}
    : { zaehljahr: s.year }),
  ...(s.method ? { zaehlweise: TRAFFIC_METHODS[s.method] } : {}),
  ...(s.d === undefined ? {} : { abstand: Math.round(s.d) }),
  x: Math.round(s.x),
  y: Math.round(s.y),
});

function roadTraffic(
  k: Knowledge,
  t: TrafficKnowledge,
  ask: TrafficAsk
): Result {
  const { area, name } = ask;
  if (t.roads.length === 0) {
    return { fehler: "Für diese Stadt hat das Stadtmodell keine Kfz-Zählung." };
  }
  const placed = streetsOf(k, t)
    .filter((s) => !name || named(s.label, askedWords(name, t.site)))
    .map((s) => (area ? { ...s, d: lineDistance(s.line, area.x, area.y) } : s));
  // a street asked by name is looked for everywhere
  const within = placed.filter(
    (s) => name !== undefined || !area || (s.d ?? 0) <= area.r
  );
  const streets = onePerStreet(within.toSorted((a, b) => b.day - a.day));
  const common = {
    ...askedLines(ask, name !== undefined),
    strassen_gezaehlt: streets.length,
    quelle: sourceOf(t.roadsCredit ?? "Verkehrszählung der Stadt"),
    hinweis:
      "Je Straße ihr stärkster gezählter Abschnitt, beide Richtungen zusammen, wo nicht anders gesagt. Die Stunde schätzt das Stadtmodell selbst, nicht das Amt: Tagesmenge mal typischer Tagesgang, keine Messung von jetzt. Nicht jede Straße ist gezählt.",
  };
  if (streets.length === 0) {
    const nearest = onePerStreet(
      placed.toSorted((a, b) => (a.d ?? 0) - (b.d ?? 0))
    ).slice(0, BEYOND);
    return {
      ...common,
      strassen: [],
      ...(nearest.length > 0
        ? { naechste_ausserhalb: nearest.map((s) => streetOut(s, ask)) }
        : {}),
    };
  }
  return {
    ...common,
    strassen: streets
      .slice(0, ask.count)
      .map((s, i) => ({ platz: i + 1, ...streetOut(s, ask) })),
  };
}

// --- trams ----------------------------------------------------------------------

/** How many stops a tram answer lists, and how many departures each. */
const STOPS = 3;
const DEPARTURES = 6;
/** How many of the stop asked by name: a hub's lines both ways. */
const DEPARTURES_ASKED = 16;
/** How far ahead a departure may be (s): the night's gaps reach past an
 *  hour. */
const AHEAD_S = 3 * 3600;
/** A car this near a stop's place stands at it (m). */
const AT_STOP_M = 1;

/** The days whose trips may run around `at`, each with the seconds since
 *  its midnight: yesterday's still run, tomorrow's begin. */
function daysAround(at: Date): { kind: TramDayKind; seconds: number }[] {
  const seconds = secondsOfDay(at);
  const next = new Date(at);
  next.setDate(next.getDate() + 1);
  return [
    { kind: previousDayKind(at), seconds: seconds + DAY_SECONDS },
    { kind: dayKindOf(at), seconds },
    { kind: dayKindOf(next), seconds: seconds - DAY_SECONDS },
  ];
}

/** The stop after the one at `i`: a trip may call at two platforms of one
 *  stop in turn. */
const onwardFrom = (names: readonly string[], i: number) =>
  names.find((name, j) => j > i && name !== names[i]);

/** A pattern's line. */
const lineOf = (t: Trams, pattern: number) =>
  t.tt.routes[t.tt.patterns[pattern].route] ?? "";

/** Whether a line is among those asked for; none asked, every one. */
const runs = (lines: readonly string[] | undefined, line: string) =>
  !lines || lines.includes(line);

interface Departure {
  in_min: number;
  linie: string;
  naechster_halt?: string;
  um: string;
  ziel: string;
}

/** The next departure of each line and destination from a stop, the
 *  soonest first and `most` of them, with the lines that leaves out; a
 *  trip that ends there leaves no more. */
function departures(
  t: Trams,
  stop: TramStop,
  at: Date,
  lines: readonly string[] | undefined,
  most: number
): { abfahrten: Departure[]; weitere_linien?: string[] } {
  const calls = new Map<number, number[]>();
  // of two platforms in turn a trip leaves for good from the second
  const leaving = stop.calls.filter(
    (c) =>
      t.stopNames[c.pattern][c.stop + 1] !== stop.name &&
      runs(lines, lineOf(t, c.pattern))
  );
  for (const { pattern, stop: i } of leaving) {
    calls.set(pattern, [...(calls.get(pattern) ?? []), i]);
  }
  const first = new Map<string, Departure & { wait: number }>();
  for (const { kind, seconds } of daysAround(at)) {
    for (const [profile, start] of t.tt.days[kind]?.trips ?? []) {
      const { pattern, t: times } = t.tt.profiles[profile];
      const ziel = t.ends[profile];
      const linie = lineOf(t, pattern);
      if (ziel === stop.name) {
        continue;
      }
      for (const i of calls.get(pattern) ?? []) {
        const wait = start + times[2 * i + 1] - seconds;
        const key = `${linie}→${ziel}`;
        const had = first.get(key);
        const onward = onwardFrom(t.stopNames[pattern], i);
        // a trip in two pieces leaves a stop twice: the piece that knows
        // where it goes on counts
        const sooner =
          !had ||
          wait < had.wait ||
          (wait === had.wait && had.naechster_halt === undefined);
        if (wait >= 0 && wait <= AHEAD_S && sooner) {
          first.set(key, {
            in_min: Math.floor(wait / 60),
            linie,
            ...(onward ? { naechster_halt: onward } : {}),
            um: clock(seconds + wait),
            wait,
            ziel,
          });
        }
      }
    }
  }
  const all = [...first.values()]
    .sort((a, b) => a.wait - b.wait)
    .map(({ wait: _, ...d }) => d);
  const abfahrten = all.slice(0, most);
  const told = new Set(abfahrten.map((d) => d.linie));
  const untold = new Set(all.map((d) => d.linie).filter((l) => !told.has(l)));
  return {
    abfahrten,
    ...(untold.size > 0 ? { weitere_linien: [...untold] } : {}),
  };
}

/** A stop with its platform nearest the middle asked. */
function placedStop(stop: TramStop, area: CountArea) {
  const [near] = stop.platforms
    .map((p) => ({
      ...p,
      d: area ? PMath.hypot(p.x - area.x, p.y - area.y) : 0,
    }))
    .sort((a, b) => a.d - b.d);
  return { ...near, stop };
}

/** The compass point a direction on the ground names. */
const compassOf = (east: number, north: number) =>
  towardCompass((PMath.atan2(east, north) * 180) / Math.PI);

/** Nearer than this (m) nothing lies in a direction: it is here. */
const HERE_M = 10;

/** Where a place lies from the middle, as an answer says it: apart from
 *  the way a tram runs, which a model else takes for it. */
const liesFrom = (
  area: CountArea,
  { d, x, y }: { d: number; x: number; y: number }
): Result =>
  area
    ? {
        abstand: Math.round(d),
        ...(d < HERE_M
          ? {}
          : { liegt: `im ${compassOf(x - area.x, y - area.y)}` }),
      }
    : {};

/** The trams under way, nearest the middle first. */
function trams(
  t: Trams,
  ask: TrafficAsk,
  lines: readonly string[] | undefined
) {
  const { area, at } = ask;
  return runningTrams(
    t.tt,
    dayKindOf(at),
    previousDayKind(at),
    secondsOfDay(at)
  )
    .filter((r) => runs(lines, r.route))
    .map((r) => {
      const p = t.patterns[r.pattern];
      const place = pointAlong(p, r.head);
      const names = t.stopNames[r.pattern];
      const stands = p.at.findIndex((d) => Math.abs(d - r.head) < AT_STOP_M);
      const ahead = p.at.findIndex((d) => d >= r.head + AT_STOP_M);
      const next = stands === -1 ? names[ahead] : onwardFrom(names, stands);
      const [east, north] = place.dir;
      const d = area ? PMath.hypot(place.x - area.x, place.y - area.y) : 0;
      return {
        d,
        out: {
          linie: r.route,
          name: `Linie ${r.route}`,
          ziel: t.ends[r.profile],
          ...(stands === -1 ? {} : { haelt_an: names[stands] }),
          ...(next === undefined ? {} : { naechster_halt: next }),
          ...liesFrom(area, { d, x: place.x, y: place.y }),
          fahrtrichtung: compassOf(east, north),
          x: Math.round(place.x),
          y: Math.round(place.y),
        },
      };
    })
    .sort((a, b) => a.d - b.d);
}

const TRAM_NOTE =
  "Nach Fahrplan, keine Live-Positionen: Verspätungen und Umleitungen stehen nicht darin, ein Feiertag fährt wie sein Wochentag. abstand und liegt gelten von der Mitte aus.";

function tramTraffic(
  t: Trams | undefined,
  ask: TrafficAsk,
  site: string
): Result {
  if (!t) {
    return {
      fehler: "Für diese Stadt hat das Stadtmodell keinen Straßenbahnfahrplan.",
    };
  }
  // "Straßenbahnlinie 11", "Tram 11"
  const line = foldName(ask.name ?? "").replace(
    /^(?:strassenbahn|tram|bahn|linie|nummer|nr| )+/u,
    ""
  );
  // a trip of two lines in one carries both: "20/29"
  const asked = t.tt.routes.filter((r) =>
    [r, ...r.split("/")].some((part) => foldName(part) === line)
  );
  const lines = asked.length > 0 ? asked : undefined;
  const byName = ask.name !== undefined && lines === undefined;
  const words = askedWords(ask.name ?? "", site);
  const exact = (s: TramStop) =>
    Number(wordsOf(s.name).join(" ") === words.join(" "));
  const served = t.stops
    .filter(
      (s) =>
        (!byName || named(s.name, words)) &&
        s.calls.some((c) => runs(lines, lineOf(t, c.pattern)))
    )
    .map((s) => placedStop(s, ask.area))
    .sort(
      (a, b) =>
        exact(b.stop) - exact(a.stop) ||
        a.d - b.d ||
        a.stop.name.localeCompare(b.stop.name, "de")
    );
  if (byName && served.length === 0) {
    return {
      fehler: `„${ask.name}“ ist im Fahrplan dieses Stadtmodells weder Linie noch Haltestelle.`,
    };
  }
  // a stop asked by name is the middle then
  const area = byName
    ? { r: ask.area?.r ?? TRAFFIC_RADIUS, x: served[0].x, y: served[0].y }
    : ask.area;
  const running = trams(t, { ...ask, area }, lines);
  const within = running.filter(
    (r) => !area || lines !== undefined || r.d <= area.r
  );
  const near = served.filter(
    (s) => area && (ask.name !== undefined || s.d <= area.r)
  );
  // none within the radius: the nearest stop beyond it
  const found = near.length > 0 ? near : served.slice(0, 1);
  const stops = found
    .slice(0, STOPS)
    // from the middle the trams are measured from
    .map(({ stop }) => placedStop(stop, area));
  return {
    ...askedLines({ ...ask, area }, lines !== undefined),
    bahnen_unterwegs: within.length,
    bahnen: within.slice(0, ask.count).map((r) => r.out),
    ...(within.length === 0 && running[0]
      ? { naechste_ausserhalb: running[0].out }
      : {}),
    ...(area
      ? {
          haltestellen: stops.map(({ d, stop, x, y }, i) => ({
            name: stop.name,
            ...liesFrom(area, { d, x, y }),
            x: Math.round(x),
            y: Math.round(y),
            ...departures(
              t,
              stop,
              ask.at,
              lines,
              byName && i === 0 ? DEPARTURES_ASKED : DEPARTURES
            ),
          })),
          ...(found.length > stops.length
            ? { weitere_haltestellen: found.length - stops.length }
            : {}),
        }
      : {}),
    quelle: sourceOf(t.tt.attribution),
    hinweis: TRAM_NOTE,
  };
}

/** `verkehr`'s answer: the counted streets by their vehicles a day, or
 *  the trams and the next departures by timetable. */
export function trafficIn(k: Knowledge, ask: TrafficAsk): Result {
  const t = k.traffic;
  if (!t) {
    return {
      fehler: "Das Stadtmodell dieser Stadt hat keine Verkehrsdaten.",
    };
  }
  return ask.kind === "kfz"
    ? roadTraffic(k, t, ask)
    : tramTraffic(t.trams, ask, t.site);
}
