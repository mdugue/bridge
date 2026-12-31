import { Raycaster, Vector2, Vector3 } from "three/webgpu";
import type { Camera } from "three/webgpu";
import { hitsInSets } from "@/lib/city/ask-solids";
import type { AskHit, AskSet } from "@/lib/city/ask-solids";
import type { FeatureInquiry } from "@/lib/city/inquiry-features";
import {
  isPorous,
  objectLook,
  thingKey,
  TOLERANCE_PX,
} from "@/lib/city/inquiry";
import type { Inquiry, InquiryObject } from "@/lib/city/inquiry";
import {
  buildingKey,
  cityObjectsAlong,
  cityObjectsOnRay,
  cityRayWaits,
  groupObjects,
} from "./city-layer";
import type { CityLayer } from "./city-layer";
import { setPickRay } from "./view-ray";

/**
 * The scene side of the "Befragen" mode (ADR 0042): asks the city what
 * stands under a screen point and marks it. A ray meets everything on its
 * way until the ground (a building behind a hill cannot be picked through
 * it); what it chooses is the first solid thing — a building, a bridge, a
 * monument, a counted flow — and a tree only where nothing solid stands on
 * the ray: a crown is a stand-in wider than its leaves, and a house half
 * behind one is what a click on it most often means. Everything else the
 * ray met is a candidate, nearest first (`Asked.candidates`): the trees in
 * front, the houses behind. A finger is not a pixel: rays on two rings
 * around the point (TOLERANCE_PX) add what they meet first to the
 * candidates, and when nothing stands exactly under the point, the thing
 * most of them chose wins (the nearest on a tie). The mark (the clay's
 * pencil hatch, and the outline round the whole of it) is the whole
 * building's ensemble (lib/city/ensembles.ts) in every tile on screen it
 * stands in, the same set demolish would take; a tree, monument or
 * bridge gets the outline alone. It stays until the next question or
 * `clear`; the hatch goes with its tile if the tile unloads. `preview`
 * moves the outline alone to another candidate for a moment. The HUD owns
 * the card and the candidates' strip; this module owns only the scene
 * state.
 */
export interface InquiryProbe {
  /** asks at a screen point (NDC; the centre when omitted) and marks
   *  what it chose — alone, or (`add`) beside what is picked already,
   *  taking it out again when it was picked */
  ask: (ndc?: { x: number; y: number }, add?: boolean) => Asked | null;
  /** puts another candidate of the last question in the active pick's
   *  place; its inquiry */
  select: (index: number) => Inquiry | null;
  /** outlines a candidate of the last question for a moment (null: the
   *  picks again) */
  preview: (index: number | null) => void;
  /** removes the mark */
  clear: () => void;
  /** the tiles changed: a level loaded since takes the mark, and the
   *  outline follows the level on screen — drawn again where a part is on
   *  `redraw` (its index back from the BVH worker) */
  refresh: (redraw?: CityLayer) => void;
  /** what is picked, in order, and which of them is the active one */
  picks: () => Picked;
  /** the active pick's candidates (what else its click met; none for a
   *  pick an answer made), and where it was clicked */
  candidates: () => Asked & { at: { x: number; y: number } | null };
  /** the building an object belongs to, as a pick would outline it: what
   *  a hover shows (hover-mark.ts). Marks nothing. */
  buildingOf: (
    layer: CityLayer,
    objectIndex: number
  ) => { key: string; subject: () => OutlineSubject };
  /** each pick's subject as outlined, in the selection's order */
  subjects: () => readonly OutlineSubject[];
  /** makes a pick the active one */
  activate: (index: number) => void;
  /** takes a pick out of the selection */
  remove: (index: number) => void;
  /**
   * Picks what stands at each world point (x, z; from above): a place
   * *Frag die Stadt* named. A point where nothing loaded stands yet, or
   * whose tile's BVH is with the worker, is `missed` — asked again once
   * the tiles change. `changed`: whether the selection is another now.
   */
  pickAt: (
    points: readonly { r?: number; x: number; z: number }[],
    replace: boolean
  ) => { changed: boolean; missed: number[] };
}

/** The selection: its picks in order and the active one's index. */
export interface Picked {
  active: number;
  picks: Inquiry[];
}

/** The most things one selection holds. */
const MAX_PICKS = 8;

/**
 * The selection after a pick with key `key`: alone (a plain question),
 * or added (`add`) — taken out again when it was in, the oldest dropped
 * past `max`. The active one is the pick, or the one before a removed.
 */
export function nextPicks<T extends { key: string }>(
  picks: readonly T[],
  pick: T,
  add: boolean,
  max = MAX_PICKS
): { active: number; picks: T[] } {
  if (!add) {
    return { active: 0, picks: [pick] };
  }
  const at = picks.findIndex((p) => p.key === pick.key);
  if (at !== -1) {
    const rest = picks.filter((_, i) => i !== at);
    return { active: Math.max(0, Math.min(at, rest.length) - 1), picks: rest };
  }
  const next = [...picks, pick].slice(-max);
  return { active: next.length - 1, picks: next };
}

/** A pick's question: what its ray met, nearest first, the chosen one. */
interface PickAsk {
  at: { x: number; y: number } | null;
  distances: number[];
  hits: ProbeHit[];
  keys: string[];
  selected: number;
}

/** What a question met: its candidates, nearest first, and the chosen. */
export interface Asked {
  candidates: { distance: number; inquiry: Inquiry; key: string }[];
  selected: number;
}

/** Rays per ring (two rings: half and full radius). */
const RING_RAYS = 8;
/** The most candidates a question offers. */
export const MAX_CANDIDATES = 8;
/** What one ring ray adds to the candidates: its first few hits. */
const RING_HITS = 2;

/** One ray's answer: which thing it hit, and how far away. */
export interface PickSample<T> {
  distance: number;
  hit: T;
  /** the thing it hit (a building's ensemble: tile + its root), for the vote */
  key: string;
  /** a stand-in wider than what it stands for (a tree's crown) */
  porous?: boolean;
}

/**
 * The thing a ray means among what it met, nearest first: the first solid
 * one; a porous one (a crown) only when nothing solid stands behind it.
 */
export function firstSolid<T>(
  hits: readonly PickSample<T>[]
): PickSample<T> | null {
  return hits.find((h) => !h.porous) ?? hits[0] ?? null;
}

/**
 * The thing a tap means when nothing stands exactly under it: the one
 * most ring rays chose, the nearest hit on a tie.
 */
export function chooseSample<T>(
  samples: readonly PickSample<T>[]
): PickSample<T> | null {
  const votes = new Map<string, { best: PickSample<T>; count: number }>();
  for (const s of samples) {
    const v = votes.get(s.key);
    if (v) {
      v.count += 1;
      if (s.distance < v.best.distance) {
        v.best = s;
      }
    } else {
      votes.set(s.key, { best: s, count: 1 });
    }
  }
  let winner: { best: PickSample<T>; count: number } | null = null;
  for (const v of votes.values()) {
    if (
      !winner ||
      v.count > winner.count ||
      (v.count === winner.count && v.best.distance < winner.best.distance)
    ) {
      winner = v;
    }
  }
  return winner?.best ?? null;
}

/**
 * The candidates of a question, nearest first, each thing once (its
 * nearest hit): everything the exact ray met and the first few each ring
 * ray met, at most `max` — the chosen one always among them.
 */
export function mergeCandidates<T>(
  chosen: PickSample<T>,
  exact: readonly PickSample<T>[],
  rings: readonly (readonly PickSample<T>[])[],
  max = MAX_CANDIDATES
): PickSample<T>[] {
  const byKey = new Map<string, PickSample<T>>([[chosen.key, chosen]]);
  for (const s of [...exact, ...rings.flatMap((r) => r.slice(0, RING_HITS))]) {
    const known = byKey.get(s.key);
    if (!known || (s.distance < known.distance && s.key !== chosen.key)) {
      byKey.set(s.key, s);
    }
  }
  const all = [...byKey.values()].sort((a, b) => a.distance - b.distance);
  // nearest first, but the chosen one is never cut
  const kept = all.slice(0, max);
  if (!kept.includes(chosen)) {
    kept[kept.length - 1] = chosen;
    kept.sort((a, b) => a.distance - b.distance);
  }
  return kept;
}

/** NDC offsets of the rays around a point: two rings of RING_RAYS. */
export function ringOffsets(
  radiusPx: number,
  viewport: { height: number; width: number }
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const r of [radiusPx / 2, radiusPx]) {
    for (let i = 0; i < RING_RAYS; i += 1) {
      const a = ((i + (r === radiusPx ? 0.5 : 0)) / RING_RAYS) * Math.PI * 2;
      out.push({
        x: ((Math.cos(a) * r) / viewport.width) * 2,
        y: ((Math.sin(a) * r) / viewport.height) * 2,
      });
    }
  }
  return out;
}

/** What a ray met: a building's object, or another askable thing. */
type ProbeHit =
  | {
      building: {
        /** where the ray met it (world) */
        at: Vector3;
        layer: CityLayer;
        objectIndex: number;
      };
    }
  | { thing: AskHit<FeatureInquiry> };

/** A building's objects in one tile. */
export interface BuildingPart {
  layer: CityLayer;
  objects: ReadonlySet<number>;
}

/** What the outline goes around: a building's ensemble (in every tile it
 *  stands in), or another thing. */
export type OutlineSubject =
  | { building: BuildingPart[] }
  | { thing: AskHit<FeatureInquiry> };

/** How far a ray looks for a thing when no building stops it (m). */
const FAR = 6000;
const CENTRE = new Vector2(0, 0);
/** Where a ray from above a place starts (m, world y) and how far below
 *  sea level it may reach: above every German city's roofs. */
const ABOVE = 3000;
const DEPTH = 200;
const DOWN = new Vector3(0, -1, 0);
/** Where a place's footprint is tried when its point stands on nothing. */
const RING_STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;
/** The widest place (its `r`, m) whose ring is tried: half-way out on a
 *  wider one stands whatever, not the place. */
const RING_MAX_R = 300;

/**
 * What stands at a place: the solid thing under its point, or — a
 * courtyard, a cloister, where nothing or only a tree's crown is there —
 * what most of its footprint's ring halfway out (`r`) stands on. Null
 * where nothing does, or while `above` cannot say yet (null: the place is
 * tried again as it can). A place too wide for its ring to mean it (a
 * park) is its point alone.
 */
export function standingAt<T>(
  p: { r?: number; x: number; z: number },
  above: (x: number, z: number) => PickSample<T>[] | null
): PickSample<T> | null {
  const under = above(p.x, p.z);
  if (!under) {
    return null;
  }
  const centre = firstSolid(under);
  if ((centre && !centre.porous) || !p.r || p.r > RING_MAX_R) {
    return centre;
  }
  const d = p.r / 2;
  const ring: PickSample<T>[] = [];
  for (const [dx, dz] of RING_STEPS) {
    const hits = above(p.x + dx * d, p.z + dz * d);
    if (!hits) {
      return null;
    }
    const hit = firstSolid(hits);
    if (hit && !hit.porous) {
      ring.push(hit);
    }
  }
  return chooseSample(ring) ?? centre;
}

/** One object of a city layer as the inquiry carries it. */
const inquiryObject = (from: CityLayer, i: number): InquiryObject => ({
  objectIndex: i,
  baseZ: from.table.baseZ[i],
  building: from.table.building[i] === 1,
  eaveH: from.table.eaveH[i],
  flags: from.table.flags[i],
  lead: from.table.ensemble[i] === i,
  source: from.table.source[i],
  facts: from.facts(i),
  look: objectLook(from.table, i),
});

export function createInquiryProbe(deps: {
  /** the camera the frame is drawn with (Modell's parallel one, or walk/fly's) */
  camera: () => Camera;
  /** the city layers on screen now */
  cities: () => readonly CityLayer[];
  /** whether a layer's tile is still loaded (shown or not) */
  isLoaded: (layer: CityLayer) => boolean;
  /** every loaded city layer, shown or not (a tile's far and baked
   *  buildings are two, with the same objects: both carry the mark) */
  loaded?: () => Iterable<CityLayer>;
  /** distance along the pick ray to the ground, or null within `far` */
  groundAlong: (raycaster: Raycaster, far: number) => number | null;
  /** the outline's subjects: what is picked, or null when nothing is; a
   *  hover over a candidate passes `flash` false (selection-outline.ts);
   *  `redraw`: the same picks' outline again (another level shows) */
  outline: (
    subjects: readonly OutlineSubject[] | null,
    flash?: boolean,
    redraw?: boolean
  ) => void;
  /** the trees, monuments and decks on screen now (lib/city/ask-items.ts) */
  things: () => Iterable<AskSet<FeatureInquiry>>;
  /** the canvas size in CSS px, for the tolerance rings */
  viewport: () => { height: number; width: number };
  /** a world point in the site's CRS (easting, northing) */
  toSite: (world: Vector3) => [number, number];
  /** whether a thing the ray met is not drawn: an instance a design's
   *  site folded away (design-site.ts); `at` where the ray met it */
  folded?: (thing: AskHit<FeatureInquiry>, at: Vector3) => boolean;
}): InquiryProbe {
  let marked: CityLayer[] = [];
  // each pick's subject as last outlined (a building's parts per tile)
  let outlined: OutlineSubject[] = [];
  // what is picked, in order
  let picks: PickSample<ProbeHit>[] = [];
  let active = 0;
  // each pick's question: what else its ray met, by the pick's key — so
  // "Hier auch" follows whichever pick's card is open
  const asks = new Map<string, PickAsk>();
  /** The active pick's question, if it was asked by a click. */
  const lastAsk = (): PickAsk | undefined => asks.get(picks[active]?.key ?? "");
  /** Forgets the questions of what is no longer picked. */
  const prune = () => {
    const live = new Set(picks.map((p) => p.key));
    for (const key of asks.keys()) {
      if (!live.has(key)) {
        asks.delete(key);
      }
    }
  };
  const ray = new Raycaster();

  const unmark = () => {
    // A tile that unloaded took its texture with it: never touch it again.
    // One merely out of view keeps its texture, and its mark must go.
    for (const layer of marked) {
      if (deps.isLoaded(layer)) {
        layer.mark(new Set());
      }
    }
    marked = [];
    outlined = [];
  };
  const clear = () => {
    unmark();
    picks = [];
    active = 0;
    asks.clear();
    deps.outline(null);
  };

  /** What the ray `ray` is set to meets before the ground (`reach`),
   *  nearest first: the `buildings` its caller found on it, and the
   *  things. */
  const met = (
    buildings: { distance: number; layer: CityLayer; objectIndex: number }[],
    reach: number,
    ground: number | null
  ): PickSample<ProbeHit>[] => {
    const at = new Vector3();
    const things = hitsInSets(
      ray.ray.origin,
      ray.ray.direction,
      deps.things(),
      reach
    ).filter((t) => !deps.folded?.(t, ray.ray.at(t.distance, at)));
    const hits: PickSample<ProbeHit>[] = [
      ...buildings.map(({ distance, layer, objectIndex }) => ({
        distance,
        hit: {
          building: {
            at: ray.ray.at(distance, new Vector3()),
            layer,
            objectIndex,
          },
        },
        key: buildingKey(layer, objectIndex),
      })),
      ...things.map((thing) => ({
        distance: thing.distance,
        hit: { thing },
        key: thingKey(thing.target),
        porous: isPorous(thing.target),
      })),
    ].sort((a, b) => a.distance - b.distance);
    // (a design stands on ground pressed under it, which the ground's
    // rays do not know: it is never behind it)
    return ground === null
      ? hits
      : hits.filter(
          (h) =>
            h.distance <= ground ||
            ("thing" in h.hit && h.hit.thing.target.kind === "design")
        );
  };

  /** One ray: everything it meets before the ground, nearest first. */
  const along = (
    ndc: { x: number; y: number } | undefined
  ): PickSample<ProbeHit>[] => {
    const camera = deps.camera();
    const reach = Math.max(
      setPickRay(ray, ndc ? new Vector2(ndc.x, ndc.y) : CENTRE, camera),
      FAR
    );
    // The ground first: a building tile behind it needs no BVH for this
    // question (city-layer.ts builds the ones the ray reaches before).
    const ground = deps.groundAlong(ray, reach);
    const buildings = cityObjectsAlong(
      camera,
      deps.cities(),
      ndc,
      ground ?? undefined
    );
    return met(buildings, reach, ground);
  };

  /** A ray straight down onto a world point: what stands there — null
   *  while a tile under it cannot say (its BVH is with the worker): the
   *  ground or a tree there would stand in for the house. */
  const fromAbove = (x: number, z: number): PickSample<ProbeHit>[] | null => {
    ray.set(new Vector3(x, ABOVE, z), DOWN);
    ray.far = ABOVE + DEPTH;
    const ground = deps.groundAlong(ray, ray.far);
    ray.far = ground ?? ray.far;
    // asked first: it starts the build of a tile that has no BVH yet
    const buildings = cityObjectsOnRay(ray, deps.cities());
    return cityRayWaits(ray, deps.cities())
      ? null
      : met(buildings, ray.far, ground);
  };
  /** A building's live ensemble (its tree, or the trees that are one
   *  building — in this tile and, by its group, in the others on screen):
   *  its parts and its inquiry (unmarked); `at` where it was asked
   *  (world). */
  const building = (layer: CityLayer, objectIndex: number, at?: Vector3) => {
    const { table } = layer;
    const own = new Set<number>();
    for (let i = 0; i < table.count; i += 1) {
      if (
        table.ensemble[i] === table.ensemble[objectIndex] &&
        layer.alive[i] === 1 &&
        layer.holds(i)
      ) {
        own.add(i);
      }
    }
    const parts: BuildingPart[] = [{ layer, objects: own }];
    const group = table.group[objectIndex];
    for (const other of group ? deps.cities() : []) {
      const objects = other === layer ? null : groupObjects(other, group);
      if (objects && objects.size > 0) {
        parts.push({ layer: other, objects });
      }
    }
    const inquiry: Inquiry = {
      kind: "building",
      tile: layer.tile,
      picked: inquiryObject(layer, objectIndex),
      tree: parts.flatMap((p) =>
        [...p.objects].map((i) => inquiryObject(p.layer, i))
      ),
      ...(at ? { at: deps.toSite(at) } : {}),
    };
    return { inquiry, parts };
  };

  const describe = (hit: ProbeHit): Inquiry =>
    "thing" in hit
      ? hit.thing.target
      : building(hit.building.layer, hit.building.objectIndex, hit.building.at)
          .inquiry;

  /** The outline's subject for a hit (a building's whole live tree). */
  const subject = (hit: ProbeHit): OutlineSubject =>
    "thing" in hit
      ? { thing: hit.thing }
      : {
          building: building(hit.building.layer, hit.building.objectIndex)
            .parts,
        };

  /** The marked parts on their tile's other loaded levels too (a tile's
   *  far and baked buildings share the object table): the level the
   *  renderer shows next carries the hatch. */
  const markLevels = () => {
    const parts = outlined.flatMap((o) => ("building" in o ? o.building : []));
    for (const level of deps.loaded?.() ?? []) {
      const part = parts.find(
        (p) => p.layer.tile === level.tile && p.layer !== level
      );
      if (part && !marked.includes(level)) {
        level.mark(
          new Set(
            parts
              .filter((p) => p.layer === part.layer)
              .flatMap((p) => [...p.objects])
          )
        );
        marked.push(level);
      }
    }
  };

  const refresh = (redraw?: CityLayer) => {
    if (!outlined.some((o) => "building" in o)) {
      return;
    }
    markLevels();
    // the outline on the level on screen, not on one the renderer hid
    const shown = [...deps.cities()];
    let changed = false;
    const moved = outlined.map((o) => {
      if (!("building" in o)) {
        return o;
      }
      let own = false;
      const parts = o.building.map((part) => {
        const layer = shown.includes(part.layer)
          ? part.layer
          : (shown.find(
              (l) =>
                l.tile === part.layer.tile &&
                [...part.objects].some((i) => l.holds(i))
            ) ?? part.layer);
        own ||= layer !== part.layer || part.layer === redraw;
        return layer === part.layer ? part : { ...part, layer };
      });
      changed ||= own;
      // an unchanged pick stays the same subject (its nameplate body is
      // kept by it)
      return own ? { building: parts } : o;
    });
    if (changed) {
      outlined = moved;
      deps.outline(moved, true, true);
    }
  };

  /** Marks the picks: the hatch on each building's tree, the outline
   *  round all of them. */
  const mark = (flash = true) => {
    unmark();
    outlined = picks.map((p) => subject(p.hit));
    // one hatch set per tile level: every pick's objects on it
    const byLayer = new Map<CityLayer, Set<number>>();
    for (const o of outlined) {
      for (const { layer, objects } of "building" in o ? o.building : []) {
        const set = byLayer.get(layer) ?? new Set<number>();
        for (const i of objects) {
          set.add(i);
        }
        byLayer.set(layer, set);
      }
    }
    for (const [layer, objects] of byLayer) {
      layer.mark(objects);
      marked.push(layer);
    }
    markLevels();
    deps.outline(outlined.length > 0 ? outlined : null, flash);
  };

  const current = (): Picked => ({
    active,
    picks: picks.map((p) => describe(p.hit)),
  });

  const ask = (ndc?: { x: number; y: number }, add = false): Asked | null => {
    const exact = along(ndc);
    const rings = ndc
      ? ringOffsets(TOLERANCE_PX, deps.viewport()).map((d) =>
          along({ x: ndc.x + d.x, y: ndc.y + d.y })
        )
      : [];
    const chosen =
      firstSolid(exact) ??
      chooseSample(
        rings
          .map((r) => firstSolid(r))
          .filter((h): h is PickSample<ProbeHit> => h !== null)
      );
    if (!chosen) {
      if (!add) {
        clear();
      }
      return null;
    }
    const kept = mergeCandidates(chosen, exact, rings);
    const selected = kept.indexOf(chosen);
    ({ picks, active } = nextPicks(picks, chosen, add));
    const taken = !picks.includes(chosen);
    prune();
    if (!taken) {
      asks.set(chosen.key, {
        at: ndc ?? null,
        distances: kept.map((k) => k.distance),
        hits: kept.map((k) => k.hit),
        keys: kept.map((k) => k.key),
        selected,
      });
    }
    mark();
    return taken ? { candidates: [], selected: -1 } : candidates();
  };

  /** The active pick's candidates, as the strip lists them. */
  const candidates = (): Asked & { at: { x: number; y: number } | null } => {
    const q = lastAsk();
    return q
      ? {
          at: q.at,
          candidates: q.hits.map((hit, i) => ({
            distance: q.distances[i],
            inquiry: describe(hit),
            key: q.keys[i],
          })),
          selected: q.selected,
        }
      : { at: null, candidates: [], selected: -1 };
  };

  const select = (index: number): Inquiry | null => {
    const q = lastAsk();
    const hit = q?.hits[index];
    const pick = picks[active];
    if (!(q && hit && pick)) {
      return null;
    }
    const key = q.keys[index];
    // a candidate already picked is not picked twice: its card opens
    const other = picks.findIndex((p, i) => i !== active && p.key === key);
    if (other !== -1) {
      active = other;
      mark(false);
      return describe(picks[other].hit);
    }
    // the pick is now that candidate: its question goes with it
    asks.delete(pick.key);
    picks[active] = { ...pick, hit, key };
    asks.set(key, { ...q, selected: index });
    mark();
    return describe(hit);
  };

  const preview = (index: number | null) => {
    const hit = index === null ? null : lastAsk()?.hits[index];
    // a hover only points: no flash (selection-outline.ts)
    if (hit) {
      deps.outline(
        outlined.map((o, i) => (i === active ? subject(hit) : o)),
        false
      );
    } else if (outlined.length > 0) {
      deps.outline(outlined, false);
    }
  };

  const activate = (index: number) => {
    if (index >= 0 && index < picks.length) {
      active = index;
    }
  };

  const remove = (index: number) => {
    if (index < 0 || index >= picks.length) {
      return;
    }
    picks = picks.filter((_, i) => i !== index);
    if (picks.length === 0) {
      clear();
      return;
    }
    active = Math.min(active > index ? active - 1 : active, picks.length - 1);
    prune();
    mark(false);
  };

  const pickAt = (
    points: readonly { r?: number; x: number; z: number }[],
    replace: boolean
  ) => {
    const missed: number[] = [];
    const found: PickSample<ProbeHit>[] = [];
    for (const [i, p] of points.entries()) {
      const hit = standingAt(p, fromAbove);
      if (!hit) {
        missed.push(i);
      } else if (!found.some((f) => f.key === hit.key)) {
        found.push(hit);
      }
    }
    if (replace) {
      picks = [];
      active = 0;
    }
    const changed = found.length > 0 || replace;
    if (changed) {
      for (const hit of found) {
        if (!picks.some((p) => p.key === hit.key)) {
          picks = [...picks, hit].slice(-MAX_PICKS);
        }
      }
      active = Math.max(0, Math.min(active, picks.length - 1));
      prune();
      mark();
    }
    return { changed, missed };
  };

  return {
    ask,
    activate,
    candidates,
    buildingOf: (layer, objectIndex) => ({
      key: buildingKey(layer, objectIndex),
      subject: () => ({ building: building(layer, objectIndex).parts }),
    }),
    subjects: () => outlined,
    clear,
    pickAt,
    picks: current,
    preview,
    refresh,
    remove,
    select,
  };
}
