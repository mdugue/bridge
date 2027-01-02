/**
 * A label plane of a raster pack (raster-pack.ts has the pack and its
 * reasons): ids, bits and codes that must arrive exactly. A texel is asked
 * whether it is its western, northern, north-eastern or north-western
 * neighbour, in that order and each once, under the pattern of which of
 * those neighbours are alike (and whether the channel before changed
 * here: where one channel of a raster changes, the others mostly do);
 * anything else is its eight bits. Flat ground (the four neighbours one
 * value) is a run length.
 *
 * A plane may span several channels (`span`: the channels `joined` to
 * it): the texel is then all of their bytes at once, asked once — a
 * paving's id, bearing and offset change together at a street's edge,
 * and four planes would each pay for that edge. No THREE, no DOM.
 */
import { contexts } from "./range-coder";
import { RUN_CONTEXTS, runLength } from "./raster-plane";
import type { Plane, PlaneCoder } from "./raster-plane";

/** The patterns a texel is asked under: four equalities among its
 *  neighbours, and whether the plane before changed here. */
const PATTERNS = 32;
/** The pattern's bits that make flat ground: west, north, north-west and
 *  north-east alike, the plane before unchanged. */
const FLAT_MASK = 23;
const FLAT = 7;

export class LabelPlane implements PlaneCoder {
  private readonly p: Plane;
  /** the channels a texel spans (1: this channel alone) */
  private readonly span: number;
  private readonly same = contexts(PATTERNS * 4);
  private readonly literal: Uint16Array;
  private readonly run = contexts(RUN_CONTEXTS);
  /** the neighbours of the texel `around` looked at last: where each
   *  lies in the raster (−1: the texel of zeros beyond its edge) */
  private w = -1;
  private n = -1;
  private ne = -1;
  private nw = -1;

  constructor(p: Plane, span = 1) {
    this.p = p;
    this.span = span;
    this.literal = contexts(256 * span);
  }

  /** Whether the texels at `a` and `b` are alike (−1: all zeros). */
  private alike(a: number, b: number): boolean {
    if (a === b) {
      return true;
    }
    const { data } = this.p;
    for (let k = 0; k < this.span; k += 1) {
      if ((a < 0 ? 0 : data[a + k]) !== (b < 0 ? 0 : data[b + k])) {
        return false;
      }
    }
    return true;
  }

  /** Whether the baked texel at `at` is the decoded one at `b` (the
   *  encoder's; the decoder's answer is read, not asked). */
  private baked(at: number, b: number): boolean {
    const { data, source } = this.p;
    if (!source) {
      return false;
    }
    for (let k = 0; k < this.span; k += 1) {
      if (source[at + k] !== (b < 0 ? 0 : data[b + k])) {
        return false;
      }
    }
    return true;
  }

  /** The texel at `to` becomes the one at `from` (−1: zeros). */
  private copy(to: number, from: number): void {
    const { data } = this.p;
    for (let k = 0; k < this.span; k += 1) {
      data[to + k] = from < 0 ? 0 : data[from + k];
    }
  }

  /** The texel at `at` as its bytes, eight bits each as they come, each
   *  under the bits before it. */
  private whole(at: number): void {
    const { data, io, source } = this.p;
    for (let k = 0; k < this.span; k += 1) {
      const value = source ? source[at + k] : 0;
      let node = 1;
      for (let i = 7; i >= 0; i -= 1) {
        node =
          (node << 1) | io.bit(this.literal, 256 * k + node, (value >>> i) & 1);
      }
      data[at + k] = node & 255;
    }
  }

  /** Whether the plane before this one changes between the texel at
   *  `at` and its western neighbour. */
  private changed(at: number, x: number): boolean {
    const { channel, channels, data } = this.p;
    return channel > 0 && x > 0 && data[at - 1] !== data[at - 1 - channels];
  }

  /** Looks at the neighbours of the texel at (`x`, `y`) — into `w`, `n`,
   *  `ne`, `nw` — and hands back the pattern they make. */
  private around(at: number, x: number, y: number): number {
    const { channels, width } = this.p;
    const stride = width * channels;
    const up = y > 0;
    let w = -1;
    if (x > 0) {
      w = at - channels;
    } else if (up) {
      w = at - stride;
    }
    const n = up ? at - stride : w;
    const nw = up && x > 0 ? at - stride - channels : n;
    const ne = up && x < width - 1 ? at - stride + channels : n;
    this.w = w;
    this.n = n;
    this.ne = ne;
    this.nw = nw;
    return (
      (this.alike(w, n) ? 1 : 0) |
      (this.alike(n, nw) ? 2 : 0) |
      (this.alike(n, ne) ? 4 : 0) |
      (this.alike(w, nw) ? 8 : 0) |
      (this.changed(at, x) ? 16 : 0)
    );
  }

  /** A texel that is not its western neighbour, into the raster at `at`:
   *  the north, the north-east, the north-west (each once), else its
   *  bytes. */
  private other(pattern: number, at: number): void {
    const { io } = this.p;
    const { n, ne, nw, w } = this;
    const base = pattern * 4;
    if (
      !this.alike(n, w) &&
      io.bit(this.same, base + 1, this.baked(at, n) ? 0 : 1) === 0
    ) {
      this.copy(at, n);
      return;
    }
    if (
      !(this.alike(ne, w) || this.alike(ne, n)) &&
      io.bit(this.same, base + 2, this.baked(at, ne) ? 0 : 1) === 0
    ) {
      this.copy(at, ne);
      return;
    }
    if (
      !(this.alike(nw, w) || this.alike(nw, n) || this.alike(nw, ne)) &&
      io.bit(this.same, base + 3, this.baked(at, nw) ? 0 : 1) === 0
    ) {
      this.copy(at, nw);
      return;
    }
    this.whole(at);
  }

  /** How many texels from `x` on are the western one in the baked row, up
   *  to the row's end or the first one the plane before changes at (the
   *  encoder's). */
  private flatFor(at: number, x: number): number {
    const { channels, source, width } = this.p;
    if (!source) {
      return 0;
    }
    let length = 0;
    while (
      x + length < width &&
      this.baked(at + length * channels, this.w) &&
      !(length > 0 && this.changed(at + length * channels, x + length))
    ) {
      length += 1;
    }
    return length;
  }

  /** Flat ground from `x` on: a run of the western texel, then (short of
   *  the row's end, and unless the plane before changes there) the one
   *  texel that is not it. Hands back the texels it covered. */
  private flat(at: number, x: number, y: number): number {
    const { channels, io, width } = this.p;
    const { w } = this;
    const length = runLength(io, this.run, this.flatFor(at, x));
    for (let i = 0; i < length; i += 1) {
      this.copy(at + i * channels, w);
    }
    const end = x + length;
    const next = at + length * channels;
    if (end >= width || (length > 0 && this.changed(next, end))) {
      return length;
    }
    // (the plane before does not change here, so the pattern says so too)
    this.other(this.around(next, end, y), next);
    return length + 1;
  }

  row(y: number): void {
    const { channel, channels, io, width } = this.p;
    const first = y * width * channels + channel;
    let x = 0;
    while (x < width) {
      const at = first + x * channels;
      const pattern = this.around(at, x, y);
      if ((pattern & FLAT_MASK) === FLAT) {
        x += this.flat(at, x, y);
      } else {
        if (
          io.bit(this.same, pattern * 4, this.baked(at, this.w) ? 0 : 1) === 0
        ) {
          this.copy(at, this.w);
        } else {
          this.other(pattern, at);
        }
        x += 1;
      }
    }
  }
}
