/**
 * A loaded design measured (ADR 0054): what its plan covers, how long and
 * wide it is, and how far its edge stands from a neighbour's — from the
 * fine plan of its own triangles (`finePlan`, design-cover.ts), on the
 * device. The figures answer *Frag die Stadt*'s questions about a design
 * (`miss_entwurf`); the triangles stay. No THREE, no DOM.
 */
import { inPlan, inRing } from "./design-cover";
import type { FinePlan, PlanMask } from "./design-cover";

type Point = readonly [number, number];
/** A footprint's outline. */
export type Ring = readonly Point[];

/** A plan's extent. */
export interface PlanExtent {
  /** what it covers, seen from above (m²); null for walls alone */
  area: number | null;
  /** the sides of the narrowest rectangle round it, the longer first (m) */
  length: number;
  width: number;
  /** that rectangle's middle (EPSG) */
  x: number;
  y: number;
  /** from the middle to a corner (m) */
  r: number;
}

/** The narrowest rectangle round a convex outline: one of its sides lies
 *  along a side of the outline. */
function narrowestBox(hull: readonly Point[]): Omit<PlanExtent, "area"> {
  let best = { size: Infinity, length: 0, width: 0, x: 0, y: 0, r: 0 };
  for (const [i, [x0, y0]] of hull.entries()) {
    const [x1, y1] = hull[(i + 1) % hull.length];
    const side = Math.hypot(x1 - x0, y1 - y0);
    if (side === 0) {
      continue;
    }
    const ux = (x1 - x0) / side;
    const uy = (y1 - y0) / side;
    const along = hull.map(([x, y]) => (x - x0) * ux + (y - y0) * uy);
    const across = hull.map(([x, y]) => (y - y0) * ux - (x - x0) * uy);
    const a0 = Math.min(...along);
    const a1 = Math.max(...along);
    const b0 = Math.min(...across);
    const b1 = Math.max(...across);
    const a = a1 - a0;
    const b = b1 - b0;
    if (a * b < best.size) {
      const am = (a0 + a1) / 2;
      const bm = (b0 + b1) / 2;
      best = {
        size: a * b,
        length: Math.max(a, b),
        width: Math.min(a, b),
        x: x0 + am * ux - bm * uy,
        y: y0 + am * uy + bm * ux,
        r: Math.hypot(a, b) / 2,
      };
    }
  }
  const { size: _, ...box } = best;
  return box;
}

/** A plan's extent. */
export function planExtent(plan: FinePlan): PlanExtent {
  let cells = 0;
  for (const c of plan.cells) {
    cells += c;
  }
  return {
    area: plan.walls ? null : cells * plan.cell * plan.cell,
    ...narrowestBox(plan.hull),
  };
}

/** The plan's edge: the middles of its marked cells that have an unmarked
 *  one beside them (EPSG). What distances are measured from. */
export interface PlanEdge {
  plan: PlanMask;
  /** x, y by turns */
  points: Float64Array;
}

export function planEdge(plan: PlanMask): PlanEdge {
  const { cells, cols, rows, cell, x0, y0 } = plan;
  const points: number[] = [];
  const open = (c: number, r: number) =>
    c < 0 || r < 0 || c >= cols || r >= rows || cells[r * cols + c] === 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (
        cells[r * cols + c] === 1 &&
        (open(c - 1, r) || open(c + 1, r) || open(c, r - 1) || open(c, r + 1))
      ) {
        points.push(x0 + (c + 0.5) * cell, y0 + (r + 0.5) * cell);
      }
    }
  }
  return { plan, points: Float64Array.from(points) };
}

/** The square of a point's distance from a segment. */
function toSegment(
  px: number,
  py: number,
  [ax, ay]: Point,
  [bx, by]: Point
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t =
    length === 0
      ? 0
      : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / length));
  const ex = ax + t * dx - px;
  const ey = ay + t * dy - py;
  return ex * ex + ey * ey;
}

/** How far the design's edge stands from a footprint, its rings (m, over
 *  the ground); 0 where they touch or overlap. */
export function gapTo(edge: PlanEdge, rings: readonly Ring[]): number {
  const { plan, points } = edge;
  if (points.length === 0) {
    return Infinity;
  }
  let best = Infinity;
  for (const ring of rings) {
    if (
      ring.some(([x, y]) => inPlan(plan, x, y)) ||
      inRing(ring, points[0], points[1])
    ) {
      return 0;
    }
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      for (let p = 0; p < points.length; p += 2) {
        best = Math.min(best, toSegment(points[p], points[p + 1], a, b));
      }
    }
  }
  // (from the edge cells' middles: half a cell inside the plan's edge)
  return Math.max(0, Math.sqrt(best) - plan.cell / 2);
}

/** The same to a point (EPSG). */
export const gapToPoint = (edge: PlanEdge, x: number, y: number): number =>
  gapTo(edge, [[[x, y]]]);
