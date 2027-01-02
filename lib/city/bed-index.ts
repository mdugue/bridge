/**
 * The beds a viewer's ballast lies on, asked point by point: where a yard
 * drapes its surface over the tracks' profiles (rail-layer.ts), half a
 * million times on a dense tile. A question leaves nothing for the garbage
 * collector: no text key for its cell, no object for a segment it tries.
 * DOM-free, THREE-free, pure.
 */
import { alongBed } from "./track-beds";
import type { Bed } from "./track-beds";

/** Side of a cell (m): over half a bed and its margin, so a segment lies
 *  in few. */
const CELL_M = 8;
const cellOf = (v: number): number => Math.floor(v / CELL_M);
/** A small integer, so a look-up makes no number object. Cells 262 km
 *  apart share one: their segments are out of each other's reach. */
const keyOf = (col: number, row: number): number =>
  ((row & 0x7f_ff) << 15) | (col & 0x7f_ff);

/** The level of the nearest bed a point lies on, its `half` and `margin`
 *  m either side (the bed's own profile, not the ground under it). */
export class BedIndex {
  /** per segment its ends, its levels there, its reach squared, and
   *  whether its bed begins and ends with it: nine numbers */
  private readonly segments: number[] = [];
  private readonly cells = new Map<number, number[]>();

  constructor(beds: readonly Omit<Bed, "drop">[], margin: number) {
    for (const { coords, half, z } of beds) {
      const last = coords.length - 2;
      for (let i = 0; i <= last; i += 1) {
        const [ax, ay] = coords[i];
        const [bx, by] = coords[i + 1];
        const reach = half + margin;
        const at = this.segments.length;
        this.segments.push(
          ax,
          ay,
          bx,
          by,
          z[i],
          z[i + 1],
          reach * reach,
          i === 0 ? 1 : 0,
          i === last ? 1 : 0
        );
        const toCol = cellOf(Math.max(ax, bx) + reach);
        const toRow = cellOf(Math.max(ay, by) + reach);
        for (let r = cellOf(Math.min(ay, by) - reach); r <= toRow; r += 1) {
          for (let c = cellOf(Math.min(ax, bx) - reach); c <= toCol; c += 1) {
            const key = keyOf(c, r);
            const cell = this.cells.get(key);
            if (cell) {
              cell.push(at);
            } else {
              this.cells.set(key, [at]);
            }
          }
        }
      }
    }
  }

  levelAt(x: number, y: number): number | null {
    const cell = this.cells.get(keyOf(cellOf(x), cellOf(y)));
    if (!cell) {
      return null;
    }
    const s = this.segments;
    let best = Infinity;
    let level = 0;
    for (const at of cell) {
      const ax = s[at];
      const ay = s[at + 1];
      const ex = s[at + 2] - ax;
      const ey = s[at + 3] - ay;
      const t = alongBed(x - ax, y - ay, ex, ey, s[at + 7] > 0, s[at + 8] > 0);
      const dx = ax + ex * t - x;
      const dy = ay + ey * t - y;
      const d2 = dx * dx + dy * dy;
      // (past a flat end `t`, and so `d2`, is NaN: in nobody's reach)
      if (d2 <= s[at + 6] && d2 < best) {
        best = d2;
        level = s[at + 4] + (s[at + 5] - s[at + 4]) * t;
      }
    }
    return best < Infinity ? level : null;
  }
}
