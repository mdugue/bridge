/**
 * The lines' beds (track-beds.ts) for point queries: the surface the rail
 * layer lays its ballast on. A yard is draped by asking some hundred
 * thousand points, so a query makes no garbage: the segments lie in one
 * flat array, the grid's cells in two more. (With an object per segment
 * tried and a text key per cell, 40 s of flight over Dresden threw away
 * 5 GB, most of what the scene's worker threw away at all.)
 * DOM-free, THREE-free, pure; no bake reads it.
 */
import type { Bed } from "./track-beds";

/** The grid's cell (m). */
const CELL_M = 8;

/** A segment's numbers in `segments`: its ends (x, y), the profile at
 *  both, the squared reach, and how far along it a point may lie (`FROM`,
 *  `TO`, in its lengths): flat ends, a bed reaches no point beyond its
 *  own, while a point past an inner segment's end is at its corner. */
const STRIDE = 9;
const REACH2 = 6;
const FROM = 7;
const TO = 8;

/** The grid cells (first and last column and row) segments reach. */
interface Cells {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

/**
 * The level of the bed nearest (x, y) within its half and `margin` of its
 * centreline: the profile, not the ground the bake laid `drop` under it.
 */
export class BedIndex {
  /** the beds indexed */
  readonly size: number;
  private readonly segments: Float64Array;
  /** the cells the grid covers, none without beds */
  private readonly grid: Cells;
  /** where a cell's segments start in `items`, one entry more than cells */
  private readonly starts: Uint32Array;
  private readonly items: Uint32Array;

  constructor(beds: readonly Bed[], margin: number) {
    this.size = beds.length;
    this.segments = segmentsOf(beds, margin);
    const count = this.segments.length / STRIDE;
    const reached = Array.from({ length: count }, (_, s) => this.cellsOf(s));
    this.grid = reached[0]
      ? { ...reached[0] }
      : { c0: 0, c1: -1, r0: 0, r1: -1 };
    for (const r of reached) {
      this.grid.c0 = Math.min(this.grid.c0, r.c0);
      this.grid.c1 = Math.max(this.grid.c1, r.c1);
      this.grid.r0 = Math.min(this.grid.r0, r.r0);
      this.grid.r1 = Math.max(this.grid.r1, r.r1);
    }
    const { c0, c1, r0, r1 } = this.grid;
    // counted, then filled: each cell's segments in the beds' order
    this.starts = new Uint32Array((c1 - c0 + 1) * (r1 - r0 + 1) + 1);
    const each = (visit: (cell: number, segment: number) => void) => {
      for (const [s, r] of reached.entries()) {
        for (let row = r.r0; row <= r.r1; row += 1) {
          for (let col = r.c0; col <= r.c1; col += 1) {
            visit(this.cellAt(col, row), s);
          }
        }
      }
    };
    each((cell) => {
      this.starts[cell + 1] += 1;
    });
    for (let i = 1; i < this.starts.length; i += 1) {
      this.starts[i] += this.starts[i - 1];
    }
    this.items = new Uint32Array(this.starts.at(-1) ?? 0);
    const next = this.starts.slice();
    each((cell, s) => {
      this.items[next[cell]] = s;
      next[cell] += 1;
    });
  }

  /** The surface of the nearest bed within reach, or null. */
  levelAt(x: number, y: number): number | null {
    const col = Math.floor(x / CELL_M);
    const row = Math.floor(y / CELL_M);
    const { c0, c1, r0, r1 } = this.grid;
    if (col < c0 || col > c1 || row < r0 || row > r1) {
      return null;
    }
    const cell = this.cellAt(col, row);
    const { segments, items } = this;
    let best = Infinity;
    let level = 0;
    for (let k = this.starts[cell]; k < this.starts[cell + 1]; k += 1) {
      const s = items[k] * STRIDE;
      const ax = segments[s];
      const ay = segments[s + 1];
      const ex = segments[s + 2] - ax;
      const ey = segments[s + 3] - ay;
      const l2 = ex * ex + ey * ey;
      const along = l2 > 0 ? ((x - ax) * ex + (y - ay) * ey) / l2 : 0;
      if (along < segments[s + FROM] || along > segments[s + TO]) {
        continue;
      }
      const t = Math.min(1, Math.max(0, along));
      const dx = ax + ex * t - x;
      const dy = ay + ey * t - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= segments[s + REACH2] && d2 < best) {
        best = d2;
        level = segments[s + 4] + (segments[s + 5] - segments[s + 4]) * t;
      }
    }
    return best < Infinity ? level : null;
  }

  private cellAt(col: number, row: number): number {
    const { c0, c1, r0 } = this.grid;
    return (row - r0) * (c1 - c0 + 1) + (col - c0);
  }

  /** The cells segment `s` reaches. */
  private cellsOf(s: number): Cells {
    const at = s * STRIDE;
    const [ax, ay, bx, by] = this.segments.subarray(at, at + 4);
    const reach = Math.sqrt(this.segments[at + REACH2]);
    return {
      c0: Math.floor((Math.min(ax, bx) - reach) / CELL_M),
      c1: Math.floor((Math.max(ax, bx) + reach) / CELL_M),
      r0: Math.floor((Math.min(ay, by) - reach) / CELL_M),
      r1: Math.floor((Math.max(ay, by) + reach) / CELL_M),
    };
  }
}

/** The beds' segments, `STRIDE` numbers each. */
function segmentsOf(beds: readonly Bed[], margin: number): Float64Array {
  const count = beds.reduce(
    (sum, bed) => sum + Math.max(0, bed.coords.length - 1),
    0
  );
  const out = new Float64Array(count * STRIDE);
  let at = 0;
  for (const bed of beds) {
    const last = bed.coords.length - 2;
    for (let i = 0; i <= last; i += 1) {
      out.set(
        [
          ...bed.coords[i],
          ...bed.coords[i + 1],
          bed.z[i],
          bed.z[i + 1],
          (bed.half + margin) ** 2,
          i === 0 ? 0 : -Infinity,
          i === last ? 1 : Infinity,
        ],
        at
      );
      at += STRIDE;
    }
  }
  return out;
}
