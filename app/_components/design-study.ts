/**
 * A loaded design measured in the scene (ADR 0054): its size and plan, the
 * gaps to the buildings beside it, and the sun it takes from their facades
 * — asked for by *Frag die Stadt*'s `miss_entwurf`, on the device. The
 * arithmetic is lib/city/design-measure.ts's and design-shade.ts's; this
 * brings them the twin: the footprints, the building tiles' BVHs as what
 * blocks the sun, the design's own, and one built for the while over what
 * the design stands in for. It runs in slices between the frames, keeps
 * nothing after, and builds no BVH a walker beside the design would not
 * have (ADR 0047).
 */
import type { Matrix4, Mesh } from "three/webgpu";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Ray,
  Vector3,
} from "three/webgpu";
import { MeshBVH } from "three-mesh-bvh";
import type { SitePoint } from "@/lib/city/ask-view";
import { inSlices } from "@/lib/city/build-steps";
import type { Steps } from "@/lib/city/build-steps";
import { inPlan, inRing } from "@/lib/city/design-cover";
import { LEAST_SUN_DEG } from "@/lib/city/design-figures";
import type {
  DesignAsk,
  DesignFigures,
  DesignNeighbour,
  DesignShade,
} from "@/lib/city/design-figures";
import {
  gapTo,
  gapToPoint,
  planEdge,
  planExtent,
} from "@/lib/city/design-measure";
import type { PlanEdge, PlanExtent, Ring } from "@/lib/city/design-measure";
import {
  buildingSun,
  facadePoints,
  shadowAt,
  sunSteps,
} from "@/lib/city/design-shade";
import type {
  ChangeReach,
  SunBlockers,
  SunStep,
} from "@/lib/city/design-shade";
import { ringsOf } from "@/lib/city/footprint-pack";
import type { FootprintPack } from "@/lib/city/footprint-pack";
import { epsgToWorld } from "@/lib/city/frames";
import type { RecenterOffset } from "@/lib/city/frames";
import { NO_FACT } from "@/lib/city/object-facts";
import { DEG2RAD, RAD2DEG } from "@/lib/city/pose";
import { bvhBuilding } from "./bvh-client";
import { buildingKey, worldBox } from "./city-layer";
import type { CityLayer } from "./city-layer";
import type { DesignSubject } from "./design-layer";

export interface DesignStudyDeps {
  offset: RecenterOffset;
  latLng: { lat: number; lng: number };
  subject: () => DesignSubject | null;
  /** the building tiles drawn now, one level a quarter, in view or not */
  cities: () => readonly CityLayer[];
  /** whether the stream has what the view asks for */
  settled: () => boolean;
  /** the footprints of the tiles in a box (EPSG), asked for where not
   *  here yet */
  footprintsIn: (
    box: readonly [number, number, number, number]
  ) => ReadonlyMap<string, FootprintPack>;
  footprintsSettled: () => Promise<void>;
  /** whether a tile in the box is without its footprints */
  footprintsLack: (box: readonly [number, number, number, number]) => boolean;
}

export interface DesignStudy {
  /** the loaded design's figures, null without one; rejects where it
   *  changes meanwhile or is stopped */
  measure: (ask: DesignAsk) => Promise<DesignFigures | null>;
  /** ends what is being measured: nobody waits for it any more */
  stop: () => void;
}

/** A neighbour is listed up to so far (m), so many of them. */
const NEAR_M = 150;
const NEAR_MOST = 6;
/** Shadows are followed so far (m): at the least sun that counts a 78 m
 *  tower's ends there. */
const SHADE_M = 400;
const SHADE_MOST = 8;
/** The names of what it stands in for, at most. */
const REPLACED_MOST = 6;
/** How long the tiles round the design are waited for (ms). */
const READY_MS = 20_000;
const READY_POLL_MS = 100;

const CHANGED = "Der Entwurf wurde während der Messung verändert.";
const STOPPED = "Die Messung wurde abgebrochen.";

const pause = async (ms: number) => {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
};

/** An object of a tile's table with a footprint. */
interface Standing {
  layer: CityLayer;
  object: number;
  rings: Ring[];
}
/** A building as the viewer picks it: its objects together. */
interface Building {
  parts: Standing[];
  /** EPSG */
  box: [number, number, number, number];
}

type Bounds = [number, number, number, number];

/** An object's bounds in the pack (EPSG), null without a footprint. */
function boundsOf(pack: FootprintPack, object: number): Bounds | null {
  const first = object === 0 ? 0 : pack.objectEnd[object - 1];
  const last = pack.objectEnd[object];
  if (first === last) {
    return null;
  }
  const from = first === 0 ? 0 : pack.ringEnd[first - 1];
  const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (let p = from; p < pack.ringEnd[last - 1]; p += 1) {
    const x = pack.xy[2 * p] / 100;
    const y = pack.xy[2 * p + 1] / 100;
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box;
}

/** How far a point lies from a box (m), 0 in it. */
const fromBox = ([x0, y0, x1, y1]: Bounds, x: number, y: number) =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));

const around = (x: number, y: number, r: number): Bounds => [
  x - r,
  y - r,
  x + r,
  y + r,
];

/** The buildings that stand within `reach` of a point; `missing`: some
 *  tile there is not loaded. */
function* standingIn(
  packs: ReadonlyMap<string, FootprintPack>,
  cities: readonly CityLayer[],
  at: { x: number; y: number },
  reach: number
): Steps<{ buildings: Building[]; missing: boolean }> {
  const out = new Map<string, Building>();
  let missing = false;
  for (const [tile, pack] of packs) {
    const quarters = cities.filter((c) => c.tile === tile);
    for (let i = 0; i < pack.objectEnd.length; i += 1) {
      if (i % 256 === 0) {
        yield;
      }
      const box = boundsOf(pack, i);
      if (!box || fromBox(box, at.x, at.y) > reach) {
        continue;
      }
      const layer = quarters.find((c) => c.holds(i));
      missing ||= !layer;
      if (!layer?.stands(i)) {
        continue;
      }
      const key = buildingKey(layer, i);
      const part = { layer, object: i, rings: ringsOf(pack, i) };
      const known = out.get(key);
      if (known) {
        known.parts.push(part);
        known.box = [
          Math.min(known.box[0], box[0]),
          Math.min(known.box[1], box[1]),
          Math.max(known.box[2], box[2]),
          Math.max(known.box[3], box[3]),
        ];
      } else {
        out.set(key, { parts: [part], box });
      }
    }
  }
  return { buildings: [...out.values()], missing };
}

/** A building's facts for the answer, its parts' taken together. */
function neighbour({ parts, box }: Building): DesignNeighbour {
  const facts = parts.map((p) => p.layer.facts(p.object));
  const heights = facts.map((f) => f.height).filter((h) => h !== NO_FACT);
  return {
    name: facts.find((f) => f.name)?.name ?? "",
    addr: facts.find((f) => f.addr)?.addr ?? "",
    id: facts[0]?.buildingId ?? "",
    height: heights.length > 0 ? Math.max(...heights) : null,
    x: (box[0] + box[2]) / 2,
    y: (box[1] + box[3]) / 2,
    z: Math.min(...parts.map((p) => p.layer.table.baseZ[p.object])),
    r: Math.hypot(box[2] - box[0], box[3] - box[1]) / 2,
  };
}

const gapOf = (edge: PlanEdge, building: Building) =>
  Math.min(...building.parts.map((p) => gapTo(edge, p.rings)));

/** The nearest buildings, by the gap to the plan's edge. */
function* nearest(
  edge: PlanEdge,
  extent: PlanExtent,
  buildings: readonly Building[]
): Steps<DesignFigures["near"]> {
  // no nearer than this, by its box: most need no measuring
  const byBound = buildings.map((b) => ({
    building: b,
    least: fromBox(b.box, extent.x, extent.y) - extent.r,
  }));
  byBound.sort((a, b) => a.least - b.least);
  const found: { building: Building; gap: number }[] = [];
  for (const { building, least } of byBound) {
    const worst = found.length < NEAR_MOST ? NEAR_M : found[NEAR_MOST - 1].gap;
    if (least > worst) {
      break;
    }
    const gap = gapOf(edge, building);
    if (gap <= worst) {
      found.push({ building, gap });
      found.sort((a, b) => a.gap - b.gap);
    }
    yield;
  }
  return found.slice(0, NEAR_MOST).map(({ building, gap }) => {
    const facts = neighbour(building);
    const toward = Math.atan2(facts.x - extent.x, facts.y - extent.y) * RAD2DEG;
    return { ...facts, gap, bearing: (toward + 360) % 360 };
  });
}

/** Whether a ray meets a mesh's triangles, from either side: a point
 *  within a wall is in the dark. By its BVH; `gone` counts the rays that
 *  found none (its tile left, or its index changed). */
function caster(
  geometry: BufferGeometry,
  matrix: Matrix4,
  box: Box3,
  gone: { rays: number }
): (ray: Ray) => boolean {
  const inverse = matrix.clone().invert();
  const local = new Ray();
  return (ray) => {
    if (!ray.intersectsBox(box)) {
      return false;
    }
    const tree = geometry.boundsTree;
    if (!(tree instanceof MeshBVH)) {
      gone.rays += 1;
      return false;
    }
    local.copy(ray).applyMatrix4(inverse);
    return tree.raycastFirst(local, DoubleSide) !== null;
  };
}

/** What stood where the design stands: its triangles in a BVH of their
 *  own, which goes with the measuring (nothing of it reaches the GPU). */
function replacedCasters(
  cities: readonly CityLayer[],
  gone: { rays: number }
): ((ray: Ray) => boolean)[] {
  return cities.flatMap((layer) => {
    const triangles = layer.hiddenTriangles();
    if (!triangles) {
      return [];
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      layer.mesh.geometry.getAttribute("position")
    );
    geometry.setIndex(new BufferAttribute(triangles, 1));
    geometry.boundsTree = new MeshBVH(geometry);
    return [
      caster(geometry, layer.mesh.matrixWorld, worldBox(layer.mesh), gone),
    ];
  });
}

/** The scene's rays toward the sun. */
function sunBlockers(
  cities: readonly CityLayer[],
  design: Mesh,
  offset: RecenterOffset,
  gone: { rays: number }
): SunBlockers {
  const ray = new Ray();
  const any =
    (casts: readonly ((r: Ray) => boolean)[]) =>
    (from: SitePoint, sun: SunStep) => {
      const p = epsgToWorld(from.x, from.y, offset);
      ray.origin.set(p.x, from.z, p.z);
      // (the frame's z is south)
      ray.direction.set(sun.east, sun.up, -sun.north);
      return casts.some((cast) => cast(ray));
    };
  design.updateWorldMatrix(true, false);
  const own = new Box3().setFromObject(design);
  return {
    city: any(
      cities.map((c) =>
        caster(c.mesh.geometry, c.mesh.matrixWorld, worldBox(c.mesh), gone)
      )
    ),
    design: any([caster(design.geometry, design.matrixWorld, own, gone)]),
    replaced: any(replacedCasters(cities, gone)),
  };
}

/** The sun the design takes of the buildings round it. A wall that stands
 *  `within` the design where the two overlap is none any more.
 *  @yields {void} between points, to hand the thread back. */
function* shadeOn(
  buildings: readonly Building[],
  edge: PlanEdge,
  steps: readonly SunStep[],
  reach: ChangeReach,
  blocked: SunBlockers,
  within: (p: SitePoint) => boolean
): Steps<Omit<DesignShade, "day">> {
  const hit: DesignShade["buildings"] = [];
  let looked = 0;
  for (const building of buildings) {
    const points = building.parts.flatMap(({ layer, object, rings }) => {
      const { baseZ, eaveH } = layer.table;
      return facadePoints(rings, baseZ[object], eaveH[object]).filter(
        (p) => !within(p)
      );
    });
    looked += points.length > 0 ? 1 : 0;
    const sun = yield* buildingSun(points, steps, reach, blocked);
    if (sun) {
      hit.push({ ...neighbour(building), gap: gapOf(edge, building), sun });
    }
  }
  const lost = (b: (typeof hit)[number]) => b.sun.today - b.sun.withDesign;
  const losing = hit
    .filter((b) => b.sun.lostArea > 0)
    .toSorted((a, b) => lost(b) - lost(a) || b.sun.lostArea - a.sun.lostArea);
  return {
    looked,
    losing: losing.length,
    gaining: hit.filter((b) => b.sun.gainedArea > 0).length,
    buildings: losing.slice(0, SHADE_MOST),
  };
}

/** What the design stands in for: how many buildings, their names, and
 *  how far and high they reach beyond its plan. */
function replacedBy(
  subject: DesignSubject,
  packs: ReadonlyMap<string, FootprintPack>,
  cities: readonly CityLayer[],
  extent: PlanExtent,
  top: number
): { replaced: DesignFigures["replaced"]; reach: ChangeReach } {
  const reach: ChangeReach = { x: extent.x, y: extent.y, r: extent.r, top };
  const names = new Map<string, string>();
  for (const [tile, objects] of subject.hidden) {
    const pack = packs.get(tile);
    for (const i of objects) {
      const layer = cities.find((c) => c.tile === tile && c.holds(i));
      if (!(layer && pack)) {
        continue;
      }
      const { name, height } = layer.facts(i);
      const key = buildingKey(layer, i);
      if (!names.get(key)) {
        names.set(key, name);
      }
      for (const [x, y] of ringsOf(pack, i).flat()) {
        reach.r = Math.max(reach.r, Math.hypot(x - extent.x, y - extent.y));
      }
      reach.top = Math.max(
        reach.top,
        layer.table.baseZ[i] + (height === NO_FACT ? 0 : height)
      );
    }
  }
  return {
    replaced: {
      count: names.size,
      names: [...names.values()].filter(Boolean).slice(0, REPLACED_MOST),
    },
    reach,
  };
}

/** `steps` as long as `check` does not throw. */
function* whileStill<T>(steps: Steps<T>, check: () => void): Steps<T> {
  for (;;) {
    check();
    const r = steps.next();
    if (r.done) {
      return r.value;
    }
    yield;
  }
}

/** The figures a design has without a plan over the ground */
function sizeOf(s: DesignSubject) {
  const [w, d, h] = s.size;
  const top = s.placement.base + h;
  return {
    title: s.title,
    parts: s.parts,
    height: h,
    top,
    overGround: s.ground === null ? null : top - s.ground,
    length: Math.max(w, d),
    width: Math.min(w, d),
    stands: false,
    area: null,
    at: {
      x: s.placement.east,
      y: s.placement.north,
      z: s.ground ?? s.placement.base,
      r: Math.hypot(w, d) / 2,
    },
    replaced: { count: 0, names: [] },
    near: [],
    to: null,
    shade: null,
    shadow: null,
    incomplete: false,
  } satisfies DesignFigures;
}

export function createDesignStudy(deps: DesignStudyDeps): DesignStudy {
  const { offset, latLng } = deps;
  const centre = new Vector3();
  /** counts the stops: what began before the last one ends */
  let stops = 0;

  /** the building tiles within `reach` of the design, once they are here
   *  with their BVHs, or what is after `READY_MS` */
  const tilesRound = async (
    at: { x: number; y: number },
    reach: number,
    check: () => void
  ): Promise<{ cities: CityLayer[]; ready: boolean }> => {
    const { x, z } = epsgToWorld(at.x, at.y, offset);
    const until = performance.now() + READY_MS;
    for (;;) {
      check();
      const near = deps.cities().filter((c) => {
        const box = worldBox(c.mesh);
        centre.set(x, box.min.y, z);
        return box.distanceToPoint(centre) <= reach;
      });
      const waits = near.filter(
        (c) => c.held !== null || !c.hasBvh() || bvhBuilding(c.mesh.geometry)
      );
      const built = near.filter((c) => !waits.includes(c));
      if (waits.length === 0 && deps.settled()) {
        return { cities: built, ready: true };
      }
      if (performance.now() >= until) {
        return { cities: built, ready: false };
      }
      const [next] = waits;
      if (next) {
        // (a build that fails leaves the tile out at the deadline)
        await (next.held ?? next.prepareBvh()).catch(() => null);
      }
      await pause(READY_POLL_MS);
    }
  };

  /** the gap to a place: to the building that stands there, all its parts,
   *  else to the point (also where its tile, which knows the parts, is not
   *  loaded) */
  const gapToPlace = (
    edge: PlanEdge,
    at: { x: number; y: number }
  ): DesignFigures["to"] => {
    for (const [tile, pack] of deps.footprintsIn(around(at.x, at.y, 0))) {
      const quarters = deps.cities().filter((c) => c.tile === tile);
      const keyOf = (i: number) => {
        const layer = quarters.find((c) => c.holds(i));
        return layer ? buildingKey(layer, i) : null;
      };
      for (let i = 0; i < pack.objectEnd.length; i += 1) {
        const box = boundsOf(pack, i);
        if (!box || fromBox(box, at.x, at.y) > 0) {
          continue;
        }
        const key = ringsOf(pack, i).some((r) => inRing(r, at.x, at.y))
          ? keyOf(i)
          : null;
        if (key !== null) {
          const gaps = Array.from(pack.objectEnd, (_, o) => o)
            .filter((o) => keyOf(o) === key)
            .map((o) => gapTo(edge, ringsOf(pack, o)));
          return { gap: Math.min(...gaps), building: true };
        }
      }
    }
    return { gap: gapToPoint(edge, at.x, at.y), building: false };
  };

  const measure = async (ask: DesignAsk): Promise<DesignFigures | null> => {
    const first = deps.subject();
    if (!first) {
      return null;
    }
    const begun = stops;
    const check = () => {
      if (stops !== begun) {
        throw new Error(STOPPED);
      }
      if (!first.still()) {
        throw new Error(CHANGED);
      }
    };
    const plan = first.plan();
    const size = sizeOf(first);
    if (!plan) {
      return size;
    }
    const extent = planExtent(plan);
    const at = { x: extent.x, y: extent.y };
    // as far as its shadow falls under the least sun that counts
    const falls = Math.min(
      SHADE_M,
      (size.overGround ?? size.height) / Math.tan(LEAST_SUN_DEG * DEG2RAD)
    );
    const reach = extent.r + Math.max(NEAR_M, ask.sun ? falls : 0);
    // (the files it asks for may set more buildings aside: `subject` again)
    deps.footprintsIn(around(at.x, at.y, reach));
    if (ask.to) {
      deps.footprintsIn(around(ask.to.x, ask.to.y, 0));
    }
    await deps.footprintsSettled();
    // (a stop that is already on its way is heard here: the slices' own
    // pauses run ahead of the page's messages until the next frame)
    await pause(0);
    const { cities, ready } = await tilesRound(at, reach, check);
    const subject = deps.subject() ?? first;
    const box = around(at.x, at.y, reach);
    const packs = deps.footprintsIn(box);
    const lacking = deps.footprintsLack(box);
    const edge = planEdge(plan);
    const gone = { rays: 0 };
    const within = (p: SitePoint) => p.z < size.top && inPlan(plan, p.x, p.y);

    function* measured(): Steps<DesignFigures> {
      const { replaced, reach: change } = replacedBy(
        subject,
        packs,
        cities,
        extent,
        size.top
      );
      const standing = yield* standingIn(packs, cities, at, reach);
      const all = standing.buildings;
      const near = yield* nearest(edge, extent, all);
      let shade: DesignShade | null = null;
      if (ask.sun) {
        const { day } = ask.sun;
        const steps = sunSteps(day, latLng.lat, latLng.lng);
        const blocked = sunBlockers(cities, subject.mesh, offset, gone);
        const found = yield* shadeOn(all, edge, steps, change, blocked, within);
        shade = { day, ...found };
      }
      return {
        ...size,
        stands: true,
        area: extent.area,
        length: extent.length,
        width: extent.width,
        at: { ...size.at, ...at, r: extent.r },
        replaced,
        near,
        to: ask.to ? gapToPlace(edge, ask.to) : null,
        shade,
        shadow: ask.sun
          ? shadowAt(
              size.overGround ?? size.height,
              ask.sun.day,
              ask.sun.minutes,
              latLng.lat,
              latLng.lng
            )
          : null,
        incomplete: !ready || lacking || standing.missing || gone.rays > 0,
      };
    }
    return await inSlices(whileStill(measured(), check));
  };
  return {
    measure,
    stop: () => {
      stops += 1;
    },
  };
}
