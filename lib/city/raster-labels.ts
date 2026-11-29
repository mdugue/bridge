/**
 * A label plane of a raster pack (raster-pack.ts has the pack and its
 * reasons): ids, bits and codes that must arrive exactly. A texel is asked
 * whether it is its western, northern, north-eastern or north-western
 * neighbour, in that order and each once, under the pattern of which of
 * those neighbours are alike (and whether the channel before changed
 * here: where one channel of a raster changes, the others mostly do);
 * anything else is its eight bits. Flat ground (the four neighbours one
 * value) is a run length. No THREE, no DOM.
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
  private readonly same = contexts(PATTERNS * 4);
  private readonly literal = contexts(256);
  private readonly run = contexts(RUN_CONTEXTS);
  /** the neighbours of the texel `around` looked at last */
  private w = 0;
  private n = 0;
  private ne = 0;
  private nw = 0;

  constructor(p: Plane) {
    this.p = p;
  }

  /** Eight bits as they come, each under the bits before it. */
  private whole(value: number): number {
    const { io } = this.p;
    let node = 1;
    for (let i = 7; i >= 0; i -= 1) {
      node = (node << 1) | io.bit(this.literal, node, (value >>> i) & 1);
    }
    return node & 255;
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
    const { channels, data, width } = this.p;
    const stride = width * channels;
    const up = y > 0;
    let w = 0;
    if (x > 0) {
      w = data[at - channels];
    } else if (up) {
      w = data[at - stride];
    }
    const n = up ? data[at - stride] : w;
    const nw = up && x > 0 ? data[at - stride - channels] : n;
    const ne = up && x < width - 1 ? data[at - stride + channels] : n;
    this.w = w;
    this.n = n;
    this.ne = ne;
    this.nw = nw;
    return (
      (w === n ? 1 : 0) |
      (n === nw ? 2 : 0) |
      (n === ne ? 4 : 0) |
      (w === nw ? 8 : 0) |
      (this.changed(at, x) ? 16 : 0)
    );
  }

  /** A texel that is not its western neighbour: the north, the
   *  north-east, the north-west (each once), else its eight bits. */
  private other(pattern: number, value: number): number {
    const { io } = this.p;
    const { n, ne, nw, w } = this;
    const at = pattern * 4;
    if (n !== w && io.bit(this.same, at + 1, value === n ? 0 : 1) === 0) {
      return n;
    }
    if (
      ne !== w &&
      ne !== n &&
      io.bit(this.same, at + 2, value === ne ? 0 : 1) === 0
    ) {
      return ne;
    }
    if (
      nw !== w &&
      nw !== n &&
      nw !== ne &&
      io.bit(this.same, at + 3, value === nw ? 0 : 1) === 0
    ) {
      return nw;
    }
    return this.whole(value);
  }

  /** How many texels from `x` on are `w` in the baked row, up to the row's
   *  end or the first one the plane before changes at (the encoder's). */
  private flatFor(at: number, x: number, w: number): number {
    const { channels, source, width } = this.p;
    if (!source) {
      return 0;
    }
    let length = 0;
    while (
      x + length < width &&
      source[at + length * channels] === w &&
      !(length > 0 && this.changed(at + length * channels, x + length))
    ) {
      length += 1;
    }
    return length;
  }

  /** Flat ground from `x` on: a run of the western value, then (short of
   *  the row's end, and unless the plane before changes there) the one
   *  texel that is not it. Hands back the texels it covered. */
  private flat(at: number, x: number, y: number): number {
    const { channels, data, io, source, width } = this.p;
    const { w } = this;
    const length = runLength(io, this.run, this.flatFor(at, x, w));
    for (let i = 0; i < length; i += 1) {
      data[at + i * channels] = w;
    }
    const end = x + length;
    const next = at + length * channels;
    if (end >= width || (length > 0 && this.changed(next, end))) {
      return length;
    }
    // (the plane before does not change here, so the pattern says so too)
    const pattern = this.around(next, end, y);
    data[next] = this.other(pattern, source ? source[next] : -1);
    return length + 1;
  }

  row(y: number): void {
    const { channel, channels, data, io, source, width } = this.p;
    const first = y * width * channels + channel;
    let x = 0;
    while (x < width) {
      const at = first + x * channels;
      const pattern = this.around(at, x, y);
      const value = source ? source[at] : -1;
      if ((pattern & FLAT_MASK) === FLAT) {
        x += this.flat(at, x, y);
      } else {
        data[at] =
          io.bit(this.same, pattern * 4, value === this.w ? 0 : 1) === 0
            ? this.w
            : this.other(pattern, value);
        x += 1;
      }
    }
  }
}
