/**
 * *Frag die Stadt*'s counting, ranking and measuring (ADR 0056, concept
 * „Zählen und messen“): `zaehle`, `rangfolge` and `miss` answered from
 * the Stadtwissen — every LoD2 building, the surveyed trees, the
 * bridges, the tram stops, the landmarks and monuments — around a point
 * or over the whole model, so a number in an answer is one the twin
 * counted, not one the model guessed. Each result names its sources and
 * what it counted; a few entries at most, so it stays small. Pure: the
 * route loads the files (`countedOf`) and hands them in. No THREE, no DOM.
 */
import { hitOf, knowledgeOf, searchKnowledge } from "./ask-knowledge";
import type { Counted, Knowledge } from "./ask-knowledge";
import { RANK_MAX } from "./ask-tools";
import type { CountKind, RankMeasure } from "./ask-tools";
import { towardCompass } from "./compass";
import * as PMath from "./portable-math";
import { foldName } from "./stadtwissen";
import { SAME_STOP_M } from "./stop-grouping";
import type {
  StadtwissenIndex,
  WissenBridge,
  WissenStop,
  WissenTile,
} from "./stadtwissen";

/** Where to count: round a point, or (null) everywhere the model reaches. */
export type CountArea = { r: number; x: number; y: number } | null;

/** How many parts of a count's breakdown a result lists. */
const BREAKDOWN = 8;
/** Walking pace for a straight line (m per minute, ~4.8 km/h). */
const WALK_M_PER_MIN = 80;

const SOURCES: Record<CountKind, string> = {
  baeume: "Baumkataster der Stadt, OpenStreetMap",
  gebaeude: "LoD2 des Landesamts",
  denkmale: "Basis-DLM, OpenStreetMap",
  bruecken: "Basis-DLM, OpenStreetMap, Wikidata",
  haltestellen: "OpenStreetMap",
  wahrzeichen: "Wikidata, LoD2",
};

const BRIDGE_KINDS: Record<string, string> = {
  road: "Straßenbrücke",
  path: "Fuß- oder Radwegbrücke",
  rail: "Bahnbrücke",
  other: "Brücke",
};

/** Two pieces of a bridge's name within this distance are one bridge,
 *  where Wikidata does not tell them apart (m). */
const SAME_BRIDGE_M = 1000;

/** One bridge's axis twice: as long and at the same middle (m). */
const SAME_AXIS_M = 2;

/** Whether two bridge pieces are one bridge: the same Wikidata item; the
 *  same axis; or the same name near each other where no two items
 *  differ. */
function sameBridge(a: WissenBridge, b: WissenBridge): boolean {
  if (a.wd && b.wd) {
    return a.wd === b.wd;
  }
  // a tile seam: each tile holds the whole bridge, nameless or not
  if (
    Math.abs(a.length - b.length) < SAME_AXIS_M &&
    PMath.hypot(a.x - b.x, a.y - b.y) < SAME_AXIS_M
  ) {
    return true;
  }
  return (
    a.name !== undefined &&
    a.name === b.name &&
    PMath.hypot(a.x - b.x, a.y - b.y) < SAME_BRIDGE_M
  );
}

/** The bridges of all tiles, one per bridge: a bridge across two tiles
 *  is the longer of its pieces, with the Wikidata item either has. */
function joinedBridges(tiles: readonly WissenTile[]): WissenBridge[] {
  const out: WissenBridge[] = [];
  for (const b of tiles.flatMap((t) => t.bridges ?? [])) {
    const i = out.findIndex((o) => sameBridge(o, b));
    if (i === -1) {
      out.push(b);
      continue;
    }
    const had = out[i];
    const [longer, shorter] = b.length > had.length ? [b, had] : [had, b];
    const wd = longer.wd ?? shorter.wd;
    const name = longer.name ?? shorter.name;
    out[i] = {
      ...longer,
      ...(wd ? { wd } : {}),
      ...(name === undefined ? {} : { name }),
    };
  }
  return out;
}

/** The stops of all tiles, one per stop: one name near itself is one. */
function joinedStops(tiles: readonly WissenTile[]): WissenStop[] {
  const out: WissenStop[] = [];
  for (const s of tiles.flatMap((t) => t.stops ?? [])) {
    const same = out.find(
      (o) =>
        o.name === s.name && PMath.hypot(o.x - s.x, o.y - s.y) < SAME_STOP_M
    );
    if (!same) {
      out.push(s);
    }
  }
  return out;
}

/** Every root Building of the tiles. */
function allBauten(tiles: readonly WissenTile[]): Counted["bauten"][number][] {
  const out: Counted["bauten"][number][] = [];
  for (const t of tiles) {
    const b = t.bauten;
    for (const [i, x] of (b?.x ?? []).entries()) {
      // the bake leaves out a use that says nothing (-1)
      const use = b?.nutzungen[b.nutzung[i]] ?? null;
      out.push({
        entry: t.buildings[b?.dir[i] ?? -1] ?? null,
        x,
        y: b?.y[i] ?? 0,
        h: (b?.h[i] ?? 0) / 10,
        use,
      });
    }
  }
  return out;
}

/** The surveyed trees of the tiles. */
function allTrees(tiles: readonly WissenTile[]): Counted["trees"][number][] {
  const out: Counted["trees"][number][] = [];
  for (const t of tiles.flatMap((tile) => (tile.trees ? [tile.trees] : []))) {
    for (const [i, x] of t.x.entries()) {
      out.push({
        x,
        y: t.y[i],
        h: t.h[i] / 10,
        art: t.arten[t.art[i]] ?? null,
        jahr: t.jahr[i] > 0 ? t.jahr[i] : null,
      });
    }
  }
  return out;
}

/** What counting reads, from every tile's columns. */
export function countedOf(tiles: readonly WissenTile[]): Counted {
  return {
    bauten: allBauten(tiles),
    trees: allTrees(tiles),
    bridges: joinedBridges(tiles),
    stops: joinedStops(tiles),
  };
}

/** A site's knowledge with what the counting tools read. */
export function countingKnowledge(
  index: StadtwissenIndex,
  tiles: readonly WissenTile[]
): Knowledge {
  return { ...knowledgeOf(index, tiles), counted: countedOf(tiles) };
}

/** One entry as counting and ranking see it. */
interface Entry {
  /** what it is, for the breakdown */
  group: string;
  /** what it is called; for the filter as well as the list */
  name: string;
  /** what else the filter may match (a botanical name, a kind) */
  also?: string;
  h?: number;
  id?: string;
  length?: number;
  year?: number;
  x: number;
  y: number;
  z?: number;
}

/** The earliest year a Wikidata date names ("5.6.1981", "1893"). */
function yearOf(values: readonly { v: string }[] | undefined): number | null {
  const years = (values ?? []).flatMap((v) => {
    const y = /(?<!\d)(?<year>\d{3,4})(?!\d)/u.exec(v.v)?.groups?.year;
    return y ? [Number(y)] : [];
  });
  return years.length > 0 ? Math.min(...years) : null;
}

function treeEntries(c: Counted): Entry[] {
  return c.trees.map((t) => ({
    group: t.art?.[0] ?? "Art nicht verzeichnet",
    name: t.art?.[0] ?? "Baum",
    ...(t.art ? { also: t.art[1] } : {}),
    ...(t.h > 0 ? { h: t.h } : {}),
    ...(t.jahr === null ? {} : { year: t.jahr }),
    x: t.x,
    y: t.y,
  }));
}

/** Every building, named from the directory where it names it; the
 *  buildings that draw a landmark are that landmark, once, as tall as
 *  the taller of its drawn and its Wikidata height. */
function buildingEntries(k: Knowledge, c: Counted): Entry[] {
  const landmarks = new Map(k.landmarks.map((lm) => [lm.id, lm]));
  const seen = new Map<string, Entry>();
  const out: Entry[] = [];
  for (const b of c.bauten) {
    const known = b.entry;
    const lm = known?.wd === undefined ? undefined : landmarks.get(known.wd);
    if (lm) {
      const had = seen.get(lm.id);
      if (had) {
        had.h = Math.max(had.h ?? 0, b.h);
        continue;
      }
      const entry: Entry = {
        group: b.use ?? "Nutzung nicht angegeben",
        name: lm.name,
        ...(b.use ? { also: b.use } : {}),
        h: Math.max(lm.h, b.h),
        id: lm.id,
        x: lm.x,
        y: lm.y,
        ...(lm.z === undefined ? {} : { z: lm.z }),
      };
      seen.set(lm.id, entry);
      out.push(entry);
      continue;
    }
    out.push({
      group: b.use ?? "Nutzung nicht angegeben",
      name: known?.name ?? known?.addr ?? b.use ?? "Gebäude",
      ...(b.use ? { also: b.use } : {}),
      ...(b.h > 0 ? { h: b.h } : {}),
      ...(known ? { id: known.id, z: known.z } : {}),
      x: b.x,
      y: b.y,
    });
  }
  return out;
}

function landmarkEntries(k: Knowledge): Entry[] {
  return k.landmarks.map((lm) => {
    const year = yearOf(lm.facts?.claims.P571);
    return {
      group: "Wahrzeichen",
      name: lm.name,
      h: lm.h,
      id: lm.id,
      ...(year === null ? {} : { year }),
      ...(lm.z === undefined ? {} : { z: lm.z }),
      x: lm.x,
      y: lm.y,
    };
  });
}

/** The entries of a kind; null where the knowledge lacks it. */
function entriesBuilt(k: Knowledge, kind: CountKind): Entry[] | null {
  const c = k.counted;
  if (kind === "wahrzeichen") {
    return landmarkEntries(k);
  }
  if (kind === "denkmale") {
    return k.monuments.map((m) => ({
      group: m.kind,
      name: m.name,
      also: m.kind,
      id: m.id,
      x: m.x,
      y: m.y,
    }));
  }
  if (!c) {
    return null;
  }
  if (kind === "baeume") {
    return treeEntries(c);
  }
  if (kind === "gebaeude") {
    return buildingEntries(k, c);
  }
  if (kind === "bruecken") {
    return c.bridges.map((b) => {
      const group = BRIDGE_KINDS[b.kind] ?? "Brücke";
      return {
        group,
        name: b.name ?? group,
        also: group,
        length: b.length,
        ...(b.wd ? { id: b.wd } : {}),
        x: b.x,
        y: b.y,
      };
    });
  }
  return c.stops.map((s) => ({
    group: "Haltestelle",
    name: s.name,
    x: s.x,
    y: s.y,
  }));
}

/** An entry with the words a filter looks for, folded once. */
interface Indexed extends Entry {
  hay: string;
}

/** Each knowledge's entries by kind, built on first ask: the knowledge
 *  is read once per server instance, its entries tens of thousands. */
const BUILT = new WeakMap<Knowledge, Map<CountKind, Indexed[] | null>>();

/** The entries of a kind, each with its filter words; null where the
 *  knowledge lacks it. */
function entriesOf(k: Knowledge, kind: CountKind): Indexed[] | null {
  let byKind = BUILT.get(k);
  if (!byKind) {
    byKind = new Map();
    BUILT.set(k, byKind);
  }
  if (!byKind.has(kind)) {
    byKind.set(
      kind,
      entriesBuilt(k, kind)?.map((e) => ({
        ...e,
        hay: foldName(`${e.name} ${e.also ?? ""} ${e.group}`),
      })) ?? null
    );
  }
  return byKind.get(kind) ?? null;
}

/** The entries in the area that match the filter's every word. */
function within(
  entries: readonly Indexed[],
  area: CountArea,
  filter: string | undefined
): Indexed[] {
  const words = filter ? foldName(filter).split(" ").filter(Boolean) : [];
  return entries.filter((e) => {
    if (area && PMath.hypot(e.x - area.x, e.y - area.y) > area.r) {
      return false;
    }
    return words.every((w) => e.hay.includes(w));
  });
}

/** Where a count looked, as a result says it. */
export function areaLine(area: CountArea): Record<string, unknown> {
  return area
    ? {
        mitte: { x: Math.round(area.x), y: Math.round(area.y) },
        umkreis_m: area.r,
      }
    : {
        gebiet:
          "das ganze Stadtmodell (so weit seine Kacheln reichen, nicht die ganze Stadt)",
      };
}

/** How many of a count's entries it names, the nearest first. */
const NEAREST = 5;

/** The entries nearest the area's middle, as `zeige` takes them. */
function nearest(found: readonly Entry[], area: { x: number; y: number }) {
  return found
    .map((e) => ({ e, d: PMath.hypot(e.x - area.x, e.y - area.y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, NEAREST)
    .map(({ e, d }) => ({
      name: e.name,
      abstand: Math.round(d),
      ...(e.id ? { id: e.id } : {}),
      x: Math.round(e.x),
      y: Math.round(e.y),
    }));
}

/** What a count may be asked. */
export interface CountAsk {
  area: CountArea;
  filter?: string;
  /** only entries taller than this (m) */
  higherThan?: number;
  kind: CountKind;
}

const UNAVAILABLE = {
  fehler:
    "Das Stadtmodell dieser Stadt kann das nicht zählen (die Daten fehlen).",
};

/** How many there are, and of what kinds, the most first. */
export function countIn(k: Knowledge, ask: CountAsk): Record<string, unknown> {
  const all = entriesOf(k, ask.kind);
  if (!all) {
    return UNAVAILABLE;
  }
  const tall = ask.higherThan;
  const found = within(all, ask.area, ask.filter).filter(
    (e) => tall === undefined || (e.h ?? 0) > tall
  );
  const groups = new Map<string, number>();
  for (const e of found) {
    groups.set(e.group, (groups.get(e.group) ?? 0) + 1);
  }
  const parts = [...groups]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([was, anzahl]) => ({ was, anzahl }));
  return {
    was: ask.kind,
    ...areaLine(ask.area),
    ...(ask.filter ? { gefiltert_nach: ask.filter } : {}),
    ...(tall === undefined ? {} : { hoeher_als_m: tall }),
    anzahl: found.length,
    ...(parts.length > 1 || ask.kind === "baeume"
      ? { aufteilung: parts.slice(0, BREAKDOWN) }
      : {}),
    ...(parts.length > BREAKDOWN
      ? { weitere_arten: parts.length - BREAKDOWN }
      : {}),
    ...(ask.area && found.length > 0
      ? { naechste: nearest(found, ask.area) }
      : {}),
    quelle: SOURCES[ask.kind],
    ...(ask.kind === "gebaeude"
      ? {
          hinweis:
            "Gezählt sind die Gebäude des LoD2-Modells, Anbauten als Teil ihres Hauses.",
        }
      : {}),
  };
}

const MEASURES: Record<
  RankMeasure,
  { einheit: string; of: (e: Entry) => number | undefined; least: boolean }
> = {
  hoehe: { einheit: "m", of: (e) => e.h, least: false },
  // the oldest first: the earliest year
  alter: { einheit: "Jahr", of: (e) => e.year, least: true },
  laenge: { einheit: "m", of: (e) => e.length, least: false },
};

/** What a ranking may be asked. */
export interface RankAsk {
  area: CountArea;
  /** how many places (1–10) */
  count: number;
  filter?: string;
  kind: CountKind;
  measure: RankMeasure;
  /** the other end: the lowest, youngest, shortest */
  reverse?: boolean;
}

/** The first places of a kind by a measure, with where each stands. */
export function rankIn(k: Knowledge, ask: RankAsk): Record<string, unknown> {
  const all = entriesOf(k, ask.kind);
  if (!all) {
    return UNAVAILABLE;
  }
  const m = MEASURES[ask.measure];
  const valued = within(all, ask.area, ask.filter).flatMap((e) => {
    const v = m.of(e);
    return v === undefined || v <= 0 ? [] : [{ e, v }];
  });
  if (valued.length === 0) {
    return {
      was: ask.kind,
      nach: ask.measure,
      ...areaLine(ask.area),
      rangfolge: [],
      hinweis: "Dafür hat das Stadtmodell hier keine Werte.",
    };
  }
  const least = m.least !== Boolean(ask.reverse);
  valued.sort((a, b) => (least ? a.v - b.v : b.v - a.v));
  const n = Math.min(Math.max(Math.round(ask.count), 1), RANK_MAX);
  return {
    was: ask.kind,
    nach: ask.measure,
    einheit: m.einheit,
    ...areaLine(ask.area),
    ...(ask.filter ? { gefiltert_nach: ask.filter } : {}),
    von_insgesamt: valued.length,
    rangfolge: valued.slice(0, n).map(({ e, v }, i) => ({
      platz: i + 1,
      name: e.name,
      wert: Math.round(v * 10) / 10,
      ...(e.id ? { id: e.id } : {}),
      x: Math.round(e.x),
      y: Math.round(e.y),
      ...(e.z === undefined ? {} : { z: Math.round(e.z) }),
    })),
    quelle: SOURCES[ask.kind],
  };
}

/** A point a measurement names: an id, a name, a position — or the
 *  visitor, when it names none. */
export interface MeasurePoint {
  id?: string;
  name?: string;
  x?: number;
  y?: number;
}

interface Resolved {
  h?: number;
  name: string;
  x: number;
  y: number;
  z?: number;
}

/** A name as the twin knows it: an entry of exactly that name (a
 *  landmark, a building, a stop, a bridge), else the first the search
 *  finds. */
function named(k: Knowledge, name: string): Resolved | null {
  const want = foldName(name);
  const hits = searchKnowledge(k, name);
  const other = [
    ...(k.counted?.stops ?? []),
    ...(k.counted?.bridges ?? []),
  ].find((e) => e.name !== undefined && foldName(e.name) === want);
  const exact =
    hits.find((h) => foldName(h.name) === want) ??
    (other ? { name: other.name ?? name, x: other.x, y: other.y } : undefined);
  return exact ?? hits[0] ?? null;
}

/** A place an id names: a landmark, a monument, a building — or a
 *  bridge by its Wikidata id, as long as it is wide. Null for none. */
export function placeOfId(
  k: Knowledge,
  id: string
): (Resolved & { r?: number }) | null {
  const hit = hitOf(k, id);
  if (hit) {
    return hit;
  }
  const bridge = k.counted?.bridges.find((b) => b.wd === id);
  return bridge
    ? {
        name: bridge.name ?? id,
        x: bridge.x,
        y: bridge.y,
        r: Math.round(bridge.length / 2),
      }
    : null;
}

function resolve(
  k: Knowledge,
  p: MeasurePoint | undefined,
  visitor: { x: number; y: number } | null
): Resolved | string {
  if (p?.id) {
    return placeOfId(k, p.id) ?? `unbekannte id ${p.id}`;
  }
  if (p?.name) {
    return named(k, p.name) ?? `„${p.name}“ kennt das Stadtmodell nicht`;
  }
  if (p?.x !== undefined && p.y !== undefined) {
    return { name: "Punkt", x: p.x, y: p.y };
  }
  if (p && (p.x !== undefined || p.y !== undefined)) {
    return "Ein Ort braucht x und y, nicht nur eins davon.";
  }
  if (!visitor) {
    return "Wo der Besucher steht, ist nicht bekannt: nenne einen Punkt.";
  }
  return { name: "Besucher", x: visitor.x, y: visitor.y };
}

const pointOut = (r: Resolved) => ({
  name: r.name,
  x: Math.round(r.x),
  y: Math.round(r.y),
  ...(r.z === undefined ? {} : { grund_ue_nn_m: Math.round(r.z) }),
  ...(r.h === undefined ? {} : { hoehe_m: Math.round(r.h) }),
});

/** How far apart two points are, in which direction, and how much higher
 *  the one stands and rises than the other. */
export function measure(
  k: Knowledge,
  from: MeasurePoint | undefined,
  to: MeasurePoint,
  visitor: { x: number; y: number } | null
): Record<string, unknown> {
  const a = resolve(k, from, visitor);
  const b = resolve(k, to, visitor);
  if (typeof a === "string" || typeof b === "string") {
    return { fehler: typeof a === "string" ? a : b };
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = PMath.hypot(dx, dy);
  // 0 = north, clockwise (the site's grid north)
  const bearing = (PMath.atan2(dx, dy) * 180) / Math.PI;
  const deg = Math.round((bearing + 360) % 360) % 360;
  const both = a.z !== undefined && b.z !== undefined;
  const tops =
    both && a.h !== undefined && b.h !== undefined
      ? Math.round((b.z ?? 0) + b.h - ((a.z ?? 0) + a.h))
      : undefined;
  return {
    von: pointOut(a),
    nach: pointOut(b),
    abstand_m: Math.round(d),
    luftlinie: true,
    richtung_grad: deg,
    himmelsrichtung: towardCompass(bearing),
    gehminuten_luftlinie: Math.max(1, Math.round(d / WALK_M_PER_MIN)),
    ...(both
      ? { grund_unterschied_m: Math.round((b.z ?? 0) - (a.z ?? 0)) }
      : {}),
    ...(tops === undefined ? {} : { spitzen_unterschied_m: tops }),
    quelle: "Stadtmodell (LoD2, DGM)",
  };
}
