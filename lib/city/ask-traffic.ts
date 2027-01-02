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
import type { CountArea } from "./ask-measure";
import { RANK_MAX, TRAFFIC_RADIUS } from "./ask-tools";
import type { TrafficKind } from "./ask-tools";
import { towardCompass } from "./compass";
import type {
  FeatureCollection,
  TrafficFeature,
  TrafficMethod,
} from "./features";
import * as PMath from "./portable-math";
import type { Point2 } from "./polyline";
import { segmentDistance2 } from "./small-buildings";
import { foldName } from "./stadtwissen";
import { tileArtifacts } from "./tile";
import { trafficFactor } from "./traffic-hours";
import {
  DAY_SECONDS,
  dayKindOf,
  measurePattern,
  pointAlong,
  previousDayKind,
  runningTrams,
  secondsOfDay,
  TRAM_STOPS_FILE,
  TRAM_TIMETABLE_FILE,
} from "./tram-timetable";
import type {
  MeasuredPattern,
  TramDayKind,
  TramTimetable,
} from "./tram-timetable";
import type { TramStopsFile } from "./tram-stops-file";

/** The published files the tool reads for a site's tiles, by their names
 *  before hashing: what scripts/prepare-sites.ts copies for the server. */
export function trafficFiles(tiles: readonly string[]): {
  roads: string[];
  tramStops: string;
  trams: string;
} {
  return {
    roads: tiles.map((t) => tileArtifacts(t).traffic.file),
    tramStops: TRAM_STOPS_FILE,
    trams: TRAM_TIMETABLE_FILE,
  };
}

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
  credit: string;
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
  trams?: Trams;
}

/** A stop's name without the town the feed writes before most of them
 *  ("Dresden Postplatz"; "DD Betriebshof …" where the name is long). */
function withoutTown(names: readonly string[]): string[] {
  const firsts = new Map<string, number>();
  for (const name of names) {
    const first = name.split(" ")[0];
    firsts.set(first, (firsts.get(first) ?? 0) + 1);
  }
  const town = [...firsts].find(([, n]) => n > names.length / 2)?.[0];
  return town === undefined
    ? [...names]
    : names.map((name) => {
        const [first, ...rest] = name.replace(`, ${town}`, "").split(" ");
        const cut = first === town || /^\p{Lu}{2}$/u.test(first);
        return (cut && rest.length > 0 ? rest : [first, ...rest]).join(" ");
      });
}

function tramsOf(tt: TramTimetable, names: TramStopsFile): Trams {
  const called = withoutTown(names.stops);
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
    credit: tt.attribution,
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
  const counted = [
    { n: p.f, share: p.hf },
    { n: p.b, share: p.hb },
  ].flatMap(({ n, share }) =>
    n === undefined || share === undefined ? [] : [{ n, share }]
  );
  const all = counted.reduce((sum, d) => sum + d.n, 0);
  return all > 0
    ? counted.reduce((sum, d) => sum + d.n * d.share, 0) / all
    : undefined;
}

/** The tool's knowledge from a site's published files; the timetable
 *  needs both of its files. */
export function trafficOf(files: {
  roads: readonly TrafficFile[];
  tramStops?: TramStopsFile;
  trams?: TramTimetable;
}): TrafficKnowledge {
  const credit = files.roads.find((f) => f.attribution)?.attribution;
  return {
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
                year: p.y,
              },
            ]
          : [];
      })
    ),
    ...(credit ? { roadsCredit: credit } : {}),
    ...(files.trams && files.tramStops
      ? { trams: tramsOf(files.trams, files.tramStops) }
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
  const m = Math.floor((((seconds / 60) % 1440) + 1440) % 1440);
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
  return [t.roadsCredit, t.trams?.credit].flatMap((credit) =>
    credit ? [{ quelle: sourceOf(credit), vermerk: credit }] : []
  );
}

/** Where the answer looked, and when. */
const askedLines = (ask: TrafficAsk): Result => ({
  was: ask.kind,
  ...(ask.name ? { name_gesucht: ask.name } : {}),
  ...(ask.area
    ? {
        mitte: { x: Math.round(ask.area.x), y: Math.round(ask.area.y) },
        umkreis_m: ask.area.r,
      }
    : { gebiet: "das ganze Stadtmodell (nicht die ganze Stadt)" }),
  szenenzeit: `${WEEKDAY.format(ask.at)}, ${clock(secondsOfDay(ask.at))} Uhr`,
});

const shown = (count: number) =>
  Math.min(Math.max(Math.round(count), 1), RANK_MAX);

/** Whether every word of the query begins a word of the name ("Carola"
 *  finds "Carolabrücke"). */
function named(name: string, query: string): boolean {
  const hay = ` ${foldName(name)}`;
  const words = foldName(query).split(" ").filter(Boolean);
  return words.length > 0 && words.every((w) => hay.includes(` ${w}`));
}

// --- motor traffic ------------------------------------------------------------

const METHODS: Record<TrafficMethod, string> = {
  census: "Straßenverkehrszählung, Tagesmittel des Jahres",
  detector: "Infrarotdetektor, Jahresmittel",
  estimate: "Schätzwert des Amts",
  loop: "Dauerzählstelle, Jahresmittel",
  man: "von Hand gezählt, auf den mittleren Tag hochgerechnet",
};

/** How far an address may stand from a nameless section to name its
 *  street (m). */
const ADDRESS_M = 80;

interface Street extends Road {
  /** its distance from the middle asked (m) */
  d?: number;
  /** its name is the nearest address's, not the count's */
  guessed?: boolean;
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
 *  "Augustusstraße 1"). */
function streetAt(k: Knowledge, x: number, y: number): string | undefined {
  let best = ADDRESS_M;
  let street: string | undefined;
  for (const b of k.buildings) {
    const d = b.addr ? PMath.hypot(b.x - x, b.y - y) : Infinity;
    if (d < best) {
      best = d;
      street = b.addr?.replace(/\s+\d.*$/u, "");
    }
  }
  return street;
}

/** Each site's sections with their place and name, built on first ask. */
const STREETS = new WeakMap<Knowledge, Street[]>();

function streetsOf(k: Knowledge, t: TrafficKnowledge): Street[] {
  let all = STREETS.get(k);
  if (!all) {
    all = t.roads.map((road) => {
      const { x, y } = middle(road.line);
      const near = road.name ? undefined : streetAt(k, x, y);
      return {
        ...road,
        guessed: near !== undefined,
        label: road.name ?? near ?? "Straße ohne Namen",
        x,
        y,
      };
    });
    STREETS.set(k, all);
  }
  return all;
}

/** One entry per street: its busiest section, the busiest street first. */
function busiest(sections: readonly Street[]): Street[] {
  const byName = new Map<string, Street>();
  for (const s of sections) {
    const had = byName.get(s.label);
    if (!had || s.day > had.day) {
      byName.set(s.label, s);
    }
  }
  return [...byName.values()].sort((a, b) => b.day - a.day);
}

/** How many streets beyond the radius an empty one is answered with. */
const BEYOND = 3;

/** The streets nearest the middle, each by its nearest section. */
function nearestStreets(sections: readonly Street[]): Street[] {
  const byName = new Map<string, Street>();
  for (const s of sections.toSorted((a, b) => (a.d ?? 0) - (b.d ?? 0))) {
    if (!byName.has(s.label)) {
      byName.set(s.label, s);
    }
  }
  return [...byName.values()].slice(0, BEYOND);
}

/** A count to the two places its estimate is good for. */
function roughly(n: number): number {
  const unit = PMath.pow(10, Math.max(Math.floor(PMath.log10(n || 1)) - 1, 0));
  return Math.round(n / unit) * unit;
}

const streetOut = (s: Street, { at, today }: TrafficAsk): Result => ({
  name: s.label,
  ...(s.guessed
    ? { name_nach: "nächste Adresse, die Zählung nennt keinen" }
    : {}),
  kfz_am_tag: s.day,
  kfz_in_der_stunde_geschaetzt: roughly((s.day / 24) * trafficFactor(at)),
  ...(s.heavy === undefined
    ? {}
    : { schwerverkehr_prozent: Math.round(s.heavy * 100) }),
  // a year to come is the register's slip, not a count
  ...(s.year === undefined || s.year > today.getFullYear()
    ? {}
    : { zaehljahr: s.year }),
  ...(s.method ? { zaehlweise: METHODS[s.method] } : {}),
  ...(s.d === undefined ? {} : { abstand_m: Math.round(s.d) }),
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
    .filter((s) => !name || named(s.label, name))
    .map((s) => (area ? { ...s, d: lineDistance(s.line, area.x, area.y) } : s));
  // a street asked by name is looked for everywhere
  const within = placed.filter(
    (s) => name !== undefined || !area || (s.d ?? 0) <= area.r
  );
  const streets = busiest(within);
  const common = {
    ...askedLines(ask),
    strassen_gezaehlt: streets.length,
    quelle: sourceOf(t.roadsCredit ?? "Verkehrszählung der Stadt"),
    hinweis:
      "Je Straße ihr stärkster gezählter Abschnitt, beide Richtungen zusammen. Die Stunde ist geschätzt: Tagesmenge mal typischer Tagesgang zur Szenenzeit, keine Messung von jetzt. Nicht jede Straße ist gezählt.",
  };
  if (streets.length === 0) {
    const nearest = nearestStreets(placed);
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
      .slice(0, shown(ask.count))
      .map((s, i) => ({ platz: i + 1, ...streetOut(s, ask) })),
  };
}

// --- trams ----------------------------------------------------------------------

/** How many stops a tram answer lists, and how many departures each. */
const STOPS = 3;
const DEPARTURES = 6;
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

interface Departure {
  in_min: number;
  linie: string;
  naechster_halt?: string;
  um: string;
  ziel: string;
}

/** The next departure of each line and destination from a stop, the
 *  soonest first; a trip that ends there leaves no more. */
function departures(
  t: Trams,
  stop: TramStop,
  at: Date,
  line: string | undefined
): Departure[] {
  const calls = new Map<number, number[]>();
  for (const { pattern, stop: i } of stop.calls) {
    calls.set(pattern, [...(calls.get(pattern) ?? []), i]);
  }
  const first = new Map<string, Departure & { wait: number }>();
  for (const { kind, seconds } of daysAround(at)) {
    for (const [profile, start] of t.tt.days[kind]?.trips ?? []) {
      const { pattern, t: times } = t.tt.profiles[profile];
      const ziel = t.ends[profile];
      const linie = t.tt.routes[t.tt.patterns[pattern].route] ?? "";
      if (ziel === stop.name || (line !== undefined && linie !== line)) {
        continue;
      }
      for (const i of calls.get(pattern) ?? []) {
        const wait = start + times[2 * i + 1] - seconds;
        const key = `${linie}→${ziel}`;
        const had = first.get(key);
        const onward = t.stopNames[pattern][i + 1];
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
  return [...first.values()]
    .sort((a, b) => a.wait - b.wait)
    .slice(0, DEPARTURES)
    .map(({ wait: _, ...d }) => d);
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

/** The trams under way, nearest the middle first. */
function trams(t: Trams, ask: TrafficAsk, line: string | undefined) {
  const { area, at } = ask;
  return runningTrams(
    t.tt,
    dayKindOf(at),
    previousDayKind(at),
    secondsOfDay(at)
  )
    .filter((r) => line === undefined || r.route === line)
    .map((r) => {
      const p = t.patterns[r.pattern];
      const place = pointAlong(p, r.head);
      const names = t.stopNames[r.pattern];
      const stands = p.at.findIndex((d) => Math.abs(d - r.head) < AT_STOP_M);
      const next = p.at.findIndex((d) => d >= r.head + AT_STOP_M);
      const [east, north] = place.dir;
      return {
        d: area ? PMath.hypot(place.x - area.x, place.y - area.y) : 0,
        out: {
          linie: r.route,
          name: `Linie ${r.route}`,
          ziel: t.ends[r.profile],
          ...(stands === -1 ? {} : { haelt_an: names[stands] }),
          ...(next === -1 ? {} : { naechster_halt: names[next] }),
          faehrt_nach: towardCompass(
            (PMath.atan2(east, north) * 180) / Math.PI
          ),
          x: Math.round(place.x),
          y: Math.round(place.y),
        },
      };
    })
    .sort((a, b) => a.d - b.d);
}

const TRAM_NOTE =
  "Nach Fahrplan, keine Live-Positionen: Verspätungen und Umleitungen stehen nicht darin, ein Feiertag fährt wie sein Wochentag.";

function tramTraffic(t: Trams | undefined, ask: TrafficAsk): Result {
  if (!t) {
    return {
      fehler: "Für diese Stadt hat das Stadtmodell keinen Straßenbahnfahrplan.",
    };
  }
  const wanted = ask.name?.replace(
    /^\s*(?:Straßenbahn|Linie|Tram|Bahn)\s+/iu,
    ""
  );
  const line = t.tt.routes.find(
    (r) => wanted !== undefined && foldName(r) === foldName(wanted)
  );
  const byName = wanted !== undefined && line === undefined;
  const served = t.stops
    .filter(
      (s) =>
        (!byName || named(s.name, wanted)) &&
        (line === undefined ||
          s.calls.some(
            (c) => t.tt.routes[t.tt.patterns[c.pattern].route] === line
          ))
    )
    .map((s) => placedStop(s, ask.area))
    .sort((a, b) => a.d - b.d || a.stop.name.localeCompare(b.stop.name, "de"));
  if (byName && served.length === 0) {
    return {
      fehler: `„${ask.name}“ ist im Fahrplan dieses Stadtmodells weder Linie noch Haltestelle.`,
    };
  }
  // a stop asked by name is the middle then
  const area =
    byName && served[0]
      ? { r: ask.area?.r ?? TRAFFIC_RADIUS, x: served[0].x, y: served[0].y }
      : ask.area;
  const running = trams(t, { ...ask, area }, line);
  const within = running.filter(
    (r) => !area || line !== undefined || r.d <= area.r
  );
  const near = served.filter(
    (s) => area && (wanted !== undefined || s.d <= area.r)
  );
  // none within the radius: the nearest stop beyond it
  const stops = (near.length > 0 ? near : served.slice(0, 1)).slice(0, STOPS);
  return {
    ...askedLines({ ...ask, area }),
    bahnen_unterwegs: within.length,
    bahnen: within.slice(0, shown(ask.count)).map(({ d, out }) => ({
      ...out,
      ...(area ? { abstand_m: Math.round(d) } : {}),
    })),
    ...(area
      ? {
          haltestellen: stops.map(({ d, stop, x, y }) => ({
            name: stop.name,
            ...(ask.area ? { abstand_m: Math.round(d) } : {}),
            x: Math.round(x),
            y: Math.round(y),
            abfahrten: departures(t, stop, ask.at, line),
          })),
        }
      : {}),
    quelle: sourceOf(t.credit),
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
    : tramTraffic(t.trams, ask);
}
