/**
 * Which existing buildings a design replaces (ADR 0054): the design's plan
 * as a mask of 1 m cells, and the LoD2 objects whose footprint it covers
 * for the most part. The layer hides those (city-layer.ts `setHidden`) and
 * brings them back when the design moves or goes. No THREE, no DOM.
 *
 * The plan counts what stands: every triangle of the design laid flat,
 * cell by cell, except the flat ones at its lowest level — a ground plate,
 * a lawn, the site plan a model often stands on — which would otherwise
 * take every house on the plot with them. A wall laid flat is a line and
 * marks the cells it crosses.
 */

import type { DesignPlacement } from "./design-placement";
import { DEG2RAD } from "./pose";
import { extendHull } from "./open-roofs";

/** A design's plan: cells of `cell` m from (x0, y0), EPSG; not 0 where it
 *  stands. */
export interface PlanMask {
  x0: number;
  y0: number;
  cell: number;
  cols: number;
  rows: number;
  cells: Uint8Array;
}

/** The plan's cell (m). */
export const PLAN_CELL_M = 1;
/** A triangle flatter than this (its normal's vertical share) and below
 *  GROUND_BAND_M over the design's lowest point is ground, not building. */
const FLAT = 0.9;
const GROUND_BAND_M = 0.5;
/** The share of a footprint the plan must cover to take the building. */
export const COVER_SHARE = 0.5;
/** The most cells a plan may have (a design 4 km across at 1 m): past it
 *  the cell grows. */
const MAX_CELLS = 16_000_000;

/** A design's site: its plan with its ground plate (every triangle laid
 *  flat; `SITE_CUT` where the ground is only cut, see `keepGroundAtWalls`),
 *  and per cell the lowest height the design reaches there (m NHN; NaN
 *  where it reaches none, or where it leaves the ground alone) — where the
 *  ground has to go under it. */
export interface SiteMask extends PlanMask {
  floors: Float32Array;
}

/** A site's cell just inside a wall or a pier that goes through the
 *  ground: the ground over its floor is cut there, not pressed down. */
export const SITE_CUT = 2;
/** How far inside such a wall the ground is only cut (m): the ground's
 *  triangles reach from a pressed vertex out past the wall. */
const CUT_BAND_M = 4;

/** The design's vertices placed (x, y EPSG, z NHN), in doubles. */
function placedVertices(
  positions: ArrayLike<number>,
  place?: DesignPlacement
): Float64Array {
  const vertices = Math.floor(positions.length / 3);
  // `place`: the positions are the design's own about its anchor (x east,
  // y up, z south), placed as `placePoint` does
  const turn = (place?.rotation ?? 0) * DEG2RAD;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const xy = new Float64Array(vertices * 3);
  for (let v = 0; v < vertices; v += 1) {
    const px = positions[v * 3];
    const py = positions[v * 3 + 1];
    const pz = positions[v * 3 + 2];
    if (place) {
      xy[v * 3] = place.east + px * c - pz * s;
      xy[v * 3 + 1] = place.north - px * s - pz * c;
      xy[v * 3 + 2] = place.base + py;
    } else {
      xy[v * 3] = px;
      xy[v * 3 + 1] = py;
      xy[v * 3 + 2] = pz;
    }
  }
  return xy;
}

/** An empty mask over the placed vertices' box, its cell grown from
 *  `cell` until it has at most `maxCells`. */
function emptyMask(
  xy: Float64Array,
  cell: number,
  maxCells: number
): { mask: PlanMask; minZ: number } {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let v = 0; v < xy.length; v += 3) {
    minX = Math.min(minX, xy[v]);
    maxX = Math.max(maxX, xy[v]);
    minY = Math.min(minY, xy[v + 1]);
    maxY = Math.max(maxY, xy[v + 1]);
    minZ = Math.min(minZ, xy[v + 2]);
  }
  let size = cell;
  while (((maxX - minX) / size + 2) * ((maxY - minY) / size + 2) > maxCells) {
    size *= 2;
  }
  const cols = Math.ceil((maxX - minX) / size) + 1;
  const rows = Math.ceil((maxY - minY) / size) + 1;
  return {
    mask: {
      x0: minX,
      y0: minY,
      cell: size,
      cols,
      rows,
      cells: new Uint8Array(cols * rows),
    },
    minZ,
  };
}

/** Calls `each` with every triangle's three placed corners. */
function eachTriangle(
  xy: Float64Array,
  index: ArrayLike<number> | null,
  each: (p: readonly number[], t: number) => void
): void {
  const vertices = xy.length / 3;
  const triangles = Math.floor((index ? index.length : vertices) / 3);
  const at = (t: number, k: number) => (index ? index[t * 3 + k] : t * 3 + k);
  const p = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let t = 0; t < triangles; t += 1) {
    for (let k = 0; k < 3; k += 1) {
      const v = at(t, k);
      p[k * 3] = xy[v * 3];
      p[k * 3 + 1] = xy[v * 3 + 1];
      p[k * 3 + 2] = xy[v * 3 + 2];
    }
    each(p, t);
  }
}

/**
 * The plan of a design's triangles: `positions` three per vertex — x, y
 * (EPSG) and z (NHN), or the design's own about its anchor with `place` —
 * and `index` three per triangle (none: in order). A Float64 copy of the
 * placed vertices lives for the call (a phone's design: 3 MB at most).
 */
export function planMask(
  positions: ArrayLike<number>,
  index: ArrayLike<number> | null,
  place?: DesignPlacement,
  cell = PLAN_CELL_M
): PlanMask | null {
  return designMasks(positions, index, place, { cell })?.plan ?? null;
}

/**
 * The design's plan (`planMask`) and its site in one pass over its
 * triangles: the site takes the flat ones at its lowest level too, in at
 * most `maxCells` cells of at least `cell` m, with the lowest height the
 * design reaches in each (`SiteMask`). With `heightAt`, the ground stays
 * at the design's rim where a wall or a pier goes through it
 * (`keepGroundAtWalls`).
 */
export function designMasks(
  positions: ArrayLike<number>,
  index: ArrayLike<number> | null,
  place?: DesignPlacement,
  {
    cell = PLAN_CELL_M,
    maxCells = MAX_CELLS,
    ground = null,
    heightAt = null,
  }: {
    cell?: number;
    maxCells?: number;
    /** today's ground at EPSG (x, y), null where none is loaded */
    heightAt?: ((x: number, y: number) => number | null) | null;
    /** 1 for each triangle that is ground whatever its form (a landscape
     *  plan's surfaces, design-plan.ts): in the site, not in the plan */
    ground?: ArrayLike<number> | null;
  } = {}
): { plan: PlanMask; site: SiteMask } | null {
  if (Math.floor(positions.length / 3) < 3) {
    return null;
  }
  const xy = placedVertices(positions, place);
  const { mask: plan, minZ } = emptyMask(xy, cell, MAX_CELLS);
  const { mask: siteCells } = emptyMask(xy, cell, maxCells);
  const site: SiteMask = {
    ...siteCells,
    floors: new Float32Array(siteCells.cols * siteCells.rows).fill(Number.NaN),
  };
  const tops = heightAt
    ? new Float32Array(site.floors.length).fill(Number.NaN)
    : undefined;
  eachTriangle(xy, index, (p, t) => {
    if (!ground?.[t] && !isGround(p, minZ)) {
      markTriangle(plan, p);
    }
    markTriangle(site, p, site.floors, tops);
  });
  if (heightAt && tops) {
    keepGroundAtWalls(site, tops, heightAt);
  }
  return { plan, site };
}

/** The cell a plan is measured on (m), and the most of them: past that the
 *  cell doubles. */
const FINE_CELL_M = 0.05;
const FINE_CELLS = 2_250_000;

/** The plan a design is measured by: its cells, and the outline round its
 *  corners themselves. */
export interface FinePlan extends PlanMask {
  /** convex, from the vertices (EPSG) */
  hull: [number, number][];
  /** nothing but upright faces, without roof or floor: the cells are
   *  those the walls stand in, and cover no area */
  walls: boolean;
}

/** The outermost vertices of a cloud, by the cells of a plan: the first
 *  and the last of every row and column. A corner that stands out is one
 *  of them, and a million vertices are down to a few thousand. */
function outermost(mask: PlanMask) {
  const { x0, y0, cell, cols, rows } = mask;
  // per row its west and east, per column its south and north vertex
  const far = [rows, rows, cols, cols].map((n) => ({
    by: new Float64Array(n).fill(-Infinity),
    at: new Float64Array(n * 2),
  }));
  const take = (
    side: number,
    bin: number,
    by: number,
    x: number,
    y: number
  ) => {
    const f = far[side];
    if (by > f.by[bin]) {
      f.by[bin] = by;
      f.at[bin * 2] = x;
      f.at[bin * 2 + 1] = y;
    }
  };
  return {
    add: (x: number, y: number) => {
      const c = Math.min(cols - 1, Math.max(0, Math.floor((x - x0) / cell)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor((y - y0) / cell)));
      take(0, r, -x, x, y);
      take(1, r, x, x, y);
      take(2, c, -y, x, y);
      take(3, c, y, x, y);
    },
    points: () =>
      far.flatMap(({ by, at }) =>
        [...by].flatMap((d, i): [number, number][] =>
          d === -Infinity ? [] : [[at[i * 2], at[i * 2 + 1]]]
        )
      ),
  };
}

/**
 * The plan a design is measured by (lib/city/design-measure.ts): finer
 * than `planMask`'s, and a cell counts only where a triangle covers its
 * middle, so the marked cells' area is the plan's own and not a cell wider
 * at every edge. Upright faces alone cover no middle: then the cells they
 * cross count. Flat ground plates stay out as they do there; null where
 * nothing else is there.
 */
export function finePlan(
  positions: ArrayLike<number>,
  index: ArrayLike<number> | null,
  place: DesignPlacement,
  ground: ArrayLike<number> | null = null
): FinePlan | null {
  if (positions.length < 9) {
    return null;
  }
  const xy = placedVertices(positions, place);
  const { mask, minZ } = emptyMask(xy, FINE_CELL_M, FINE_CELLS);
  const outer = outermost(mask);
  const mark = (edges: boolean) => {
    eachTriangle(xy, index, (p, t) => {
      if (!ground?.[t] && !isGround(p, minZ)) {
        markTriangle(mask, p, undefined, undefined, edges);
        outer.add(p[0], p[1]);
        outer.add(p[3], p[4]);
        outer.add(p[6], p[7]);
      }
    });
  };
  mark(false);
  const walls = !mask.cells.includes(1);
  if (walls) {
    mark(true);
  }
  const hull = convexHull(outer.points());
  return hull.length < 3 ? null : { ...mask, hull, walls };
}

/** Whether all eight neighbours of a marked cell are marked too: the
 *  site's core, as against its rim. */
export function inCore(mask: PlanMask, c: number, r: number): boolean {
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      const x = c + dc;
      const y = r + dr;
      if (
        x < 0 ||
        y < 0 ||
        x >= mask.cols ||
        y >= mask.rows ||
        mask.cells[y * mask.cols + x] === 0
      ) {
        return false;
      }
    }
  }
  return true;
}

/** Calls `each` with every cell beside cell `i`, -1 for one off the mask. */
function eachBeside(
  { cols, rows }: PlanMask,
  i: number,
  each: (beside: number) => void
): void {
  const c = i % cols;
  const r = Math.floor(i / cols);
  for (let y = r - 1; y <= r + 1; y += 1) {
    for (let x = c - 1; x <= c + 1; x += 1) {
      if (x !== c || y !== r) {
        const on = x >= 0 && y >= 0 && x < cols && y < rows;
        each(on ? y * cols + x : -1);
      }
    }
  }
}

/**
 * Leaves the ground alone where the design goes through it, from under the
 * ground to over it, along the edge of what is under it: a pier, an
 * abutment, a house wall with its foundation meets the ground that is
 * there, whether the sky is beside it or the deck it carries. Cut or
 * pressed down to the foundation's foot there, as it is further in, the
 * ground would open a trench around it. Behind that edge the ground is
 * only cut for a few metres (`SITE_CUT`).
 */
function keepGroundAtWalls(
  site: SiteMask,
  tops: Float32Array,
  heightAt: (x: number, y: number) => number | null
): void {
  const { cells, cols, floors } = site;
  /** the design goes from under the ground (`z`) to over it in cell `i` */
  const through = (i: number): number | null => {
    const z = heightAt(
      site.x0 + ((i % cols) + 0.5) * site.cell,
      site.y0 + (Math.floor(i / cols) + 0.5) * site.cell
    );
    return z !== null && floors[i] < z && tops[i] > z ? z : null;
  };
  let edge: number[] = [];
  for (let i = 0; i < cells.length; i += 1) {
    // the highest floor beside it: where that is its own, it is no edge
    // (most cells, whose ground is not asked for)
    let beside = Number.NEGATIVE_INFINITY;
    if (cells[i] !== 0) {
      eachBeside(site, i, (j) => {
        beside = Math.max(
          beside,
          j < 0 || cells[j] === 0 ? Number.POSITIVE_INFINITY : floors[j]
        );
      });
    }
    if (beside > floors[i]) {
      const z = through(i);
      if (z !== null && beside >= z) {
        edge.push(i);
      }
    }
  }
  const seen = new Set(edge);
  const kept = edge;
  for (let d = site.cell; d <= CUT_BAND_M; d += site.cell) {
    const next: number[] = [];
    for (const i of edge) {
      eachBeside(site, i, (j) => {
        if (j >= 0 && cells[j] !== 0 && !seen.has(j) && through(j) !== null) {
          seen.add(j);
          next.push(j);
          cells[j] = SITE_CUT;
        }
      });
    }
    edge = next;
  }
  for (const i of kept) {
    floors[i] = Number.NaN;
  }
}

/** Whether a triangle lies flat at the design's lowest level. */
function isGround(p: readonly number[], minZ: number): boolean {
  if (Math.max(p[2], p[5], p[8]) > minZ + GROUND_BAND_M) {
    return false;
  }
  const ax = p[3] - p[0];
  const ay = p[4] - p[1];
  const az = p[5] - p[2];
  const bx = p[6] - p[0];
  const by = p[7] - p[1];
  const bz = p[8] - p[2];
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  return len === 0 || Math.abs(nz) / len >= FLAT;
}

/**
 * Marks the cells a triangle laid flat touches: those whose middle it
 * covers, and with `edges` those its edges cross (a wall laid flat is all
 * edge). With `floors`, each marked cell keeps the lowest height the
 * triangle has there (at the cell's middle, or where an edge crosses it),
 * with `tops` the highest.
 */
function markTriangle(
  mask: PlanMask,
  p: readonly number[],
  floors?: Float32Array,
  tops?: Float32Array,
  edges = true
): void {
  const { x0, y0, cell, cols, rows, cells } = mask;
  const cx = (x: number) => (x - x0) / cell;
  const cy = (y: number) => (y - y0) / cell;
  const ax = cx(p[0]);
  const ay = cy(p[1]);
  const bx = cx(p[3]);
  const by = cy(p[4]);
  const qx = cx(p[6]);
  const qy = cy(p[7]);
  const set = (c: number, r: number, z: number) => {
    if (c >= 0 && r >= 0 && c < cols && r < rows) {
      const i = r * cols + c;
      cells[i] = 1;
      if (floors && !(floors[i] <= z)) {
        floors[i] = z;
      }
      if (tops && !(tops[i] >= z)) {
        tops[i] = z;
      }
    }
  };
  const line = (
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number
  ) => {
    const steps = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 2);
    for (let i = 0; i <= steps; i += 1) {
      const f = steps === 0 ? 0 : i / steps;
      set(
        Math.floor(x1 + (x2 - x1) * f),
        Math.floor(y1 + (y2 - y1) * f),
        z1 + (z2 - z1) * f
      );
    }
  };
  if (edges) {
    line(ax, ay, p[2], bx, by, p[5]);
    line(bx, by, p[5], qx, qy, p[8]);
    line(qx, qy, p[8], ax, ay, p[2]);
  }
  const area = (bx - ax) * (qy - ay) - (qx - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) {
    return;
  }
  const c0 = Math.max(0, Math.floor(Math.min(ax, bx, qx)));
  const c1 = Math.min(cols - 1, Math.ceil(Math.max(ax, bx, qx)));
  const r0 = Math.max(0, Math.floor(Math.min(ay, by, qy)));
  const r1 = Math.min(rows - 1, Math.ceil(Math.max(ay, by, qy)));
  for (let r = r0; r <= r1; r += 1) {
    const y = r + 0.5;
    for (let c = c0; c <= c1; c += 1) {
      const x = c + 0.5;
      const w0 = (bx - x) * (qy - y) - (qx - x) * (by - y);
      const w1 = (qx - x) * (ay - y) - (ax - x) * (qy - y);
      const w2 = (ax - x) * (by - y) - (bx - x) * (ay - y);
      if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) {
        // the height at the middle, by the corners' weights
        set(c, r, (w0 * p[2] + w1 * p[5] + w2 * p[8]) / (w0 + w1 + w2));
      }
    }
  }
}

/** The lowest height the design reaches at EPSG (x, y), or null where its
 *  site does not reach or leaves the ground alone. */
export function siteFloor(site: SiteMask, x: number, y: number): number | null {
  const c = Math.floor((x - site.x0) / site.cell);
  const r = Math.floor((y - site.y0) / site.cell);
  if (c < 0 || r < 0 || c >= site.cols || r >= site.rows) {
    return null;
  }
  const z = site.floors[r * site.cols + c];
  return Number.isNaN(z) ? null : z;
}

/** Whether EPSG (x, y) lies in a cell the plan marks. */
export function inPlan(mask: PlanMask, x: number, y: number): boolean {
  const c = Math.floor((x - mask.x0) / mask.cell);
  const r = Math.floor((y - mask.y0) / mask.cell);
  return (
    c >= 0 &&
    r >= 0 &&
    c < mask.cols &&
    r < mask.rows &&
    mask.cells[r * mask.cols + c] !== 0
  );
}

/** Even-odd test of a point against one ring. */
export function inRing(
  ring: readonly (readonly [number, number])[],
  x: number,
  y: number
): boolean {
  let inside = false;
  let j = ring.length - 1;
  for (let i = 0; i < ring.length; i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
    j = i;
  }
  return inside;
}

/**
 * The share of an object's footprint (its polygons, EPSG rings) the plan
 * covers, sampled at the plan's cells; a footprint smaller than a cell is
 * asked at its first vertex.
 */
export function coveredShare(
  mask: PlanMask,
  polys: readonly (readonly [number, number][])[]
): number {
  let inside = 0;
  let covered = 0;
  for (const ring of polys) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const [x, y] of ring) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const right = mask.x0 + mask.cols * mask.cell;
    const top = mask.y0 + mask.rows * mask.cell;
    if (maxX < mask.x0 || minX > right || maxY < mask.y0 || minY > top) {
      continue;
    }
    const step = mask.cell;
    let samples = 0;
    for (let y = minY + step / 2; y < maxY; y += step) {
      for (let x = minX + step / 2; x < maxX; x += step) {
        if (inRing(ring, x, y)) {
          samples += 1;
          if (inPlan(mask, x, y)) {
            covered += 1;
          }
        }
      }
    }
    if (samples === 0 && ring.length > 0) {
      samples = 1;
      if (inPlan(mask, ring[0][0], ring[0][1])) {
        covered += 1;
      }
    }
    inside += samples;
  }
  return inside === 0 ? 0 : covered / inside;
}

/** The objects of a tile whose footprints the plan covers for at least
 *  `share`: what the design takes. */
export function coveredObjects(
  mask: PlanMask,
  /** how many objects the tile has, and each one's footprint (its rings) */
  objects: number,
  ringsOf: (object: number) => readonly (readonly [number, number][])[],
  share = COVER_SHARE
): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < objects; i += 1) {
    const polys = ringsOf(i);
    if (polys.length > 0 && coveredShare(mask, polys) >= share) {
      out.add(i);
    }
  }
  return out;
}

/**
 * The plan's outline for the minimap: the convex hull of its marked cells'
 * corners (EPSG, anticlockwise), or null for an empty plan.
 */
export function planHull(mask: PlanMask): [number, number][] | null {
  const points: [number, number][] = [];
  for (let r = 0; r < mask.rows; r += 1) {
    // a row's first and last marked cell carry its hull corners
    let first = -1;
    let last = -1;
    for (let c = 0; c < mask.cols; c += 1) {
      if (mask.cells[r * mask.cols + c] !== 0) {
        if (first < 0) {
          first = c;
        }
        last = c;
      }
    }
    if (first >= 0) {
      const y = mask.y0 + r * mask.cell;
      const xa = mask.x0 + first * mask.cell;
      const xb = mask.x0 + (last + 1) * mask.cell;
      points.push([xa, y], [xa, y + mask.cell], [xb, y], [xb, y + mask.cell]);
    }
  }
  return points.length < 3 ? null : convexHull(points);
}

/** Andrew's monotone chain, anticlockwise. */
export function convexHull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lower: [number, number][] = [];
  for (const p of sorted) {
    extendHull(lower, p);
  }
  const upper: [number, number][] = [];
  for (const p of sorted.toReversed()) {
    extendHull(upper, p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
