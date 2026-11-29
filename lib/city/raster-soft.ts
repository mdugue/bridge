/**
 * A soft plane of a raster pack (raster-pack.ts has the pack and its
 * reasons): a field — distances, angles, shares of sky. A texel is
 * predicted from its decoded neighbours as JPEG-LS predicts it (the
 * median of west, north and their plane), corrected by what its context
 * (the three gradients round it) has been off by, and the rest is coded
 * by its size under that context and the size of its neighbours' rests.
 * Flat ground (its four neighbours one value) is a run length.
 *
 * With `near` > 0 the rest is rounded to steps of 2·near + 1: the texel
 * arrives within `near` of its baked value, never further. Both ends
 * predict from the values as they arrive, so nothing drifts. Integers
 * only. No THREE, no DOM.
 */
import { contexts } from "./range-coder";
import { RUN_CONTEXTS, runLength } from "./raster-plane";
import type { Plane, PlaneCoder } from "./raster-plane";

/** Contexts: the three gradients, each in nine grades, mirrored onto the
 *  half whose first non-zero grade is positive. */
const GRADES = 405;
/** A context's correction is halved in weight after this many texels. */
const RESET = 64;
/** The neighbours' rest sizes, in eight buckets. */
const ENERGY = Uint8Array.from({ length: 64 }, (_, e) => {
  const at = [0, 1, 2, 4, 6, 10, 18].findIndex((limit) => e <= limit);
  return at === -1 ? 7 : at;
});

const clamped = (value: number): number => Math.max(0, Math.min(255, value));

export class SoftPlane implements PlaneCoder {
  private readonly p: Plane;
  private readonly near: number;
  private readonly step: number;
  private readonly t1: number;
  private readonly t2: number;
  private readonly t3: number;
  private readonly zero = contexts(GRADES * 3);
  private readonly sign = contexts(GRADES);
  private readonly klass = contexts(8 * 16);
  private readonly mantissa = contexts(8 * 16);
  private readonly run = contexts(RUN_CONTEXTS);
  /** per context: the sum of what it was off by, over how many texels,
   *  and the correction that follows */
  private readonly off = new Int32Array(GRADES);
  private readonly seen = new Int32Array(GRADES).fill(1);
  private readonly fix = new Int32Array(GRADES);
  /** the rest sizes of the row above and of this row (one ahead of x) */
  private above: Uint8Array;
  private here: Uint8Array;

  constructor(p: Plane, near: number) {
    this.p = p;
    this.near = near;
    this.step = 2 * near + 1;
    // JPEG-LS's default thresholds for eight bits
    this.t1 = 3 + 3 * near;
    this.t2 = 7 + 5 * near;
    this.t3 = 21 + 7 * near;
    this.above = new Uint8Array(p.width + 1);
    this.here = new Uint8Array(p.width + 1);
  }

  /** A gradient's grade, −4…4. */
  private grade(g: number): number {
    const a = Math.abs(g);
    let q = 4;
    if (a <= this.near) {
      q = 0;
    } else if (a < this.t1) {
      q = 1;
    } else if (a < this.t2) {
      q = 2;
    } else if (a < this.t3) {
      q = 3;
    }
    return g < 0 ? -q : q;
  }

  /** The size of a rest (≥ 1): its bit length in unary, the bit below the
   *  leading one under a context, the others as they are. */
  private size(bucket: number, m: number): number {
    const { io } = this.p;
    const base = bucket * 16;
    const wanted = 31 - Math.clz32(m);
    let k = 0;
    while (k < 15 && io.bit(this.klass, base + k, k < wanted ? 1 : 0) === 1) {
      k += 1;
    }
    if (k === 0) {
      return 1;
    }
    const top = io.bit(this.mantissa, base + k, (m >>> (k - 1)) & 1);
    const rest = k > 1 ? io.direct(m & ((1 << (k - 1)) - 1), k - 1) : 0;
    return (1 << k) | (top << (k - 1)) | rest;
  }

  /** A rest in steps: zero or not, its sign, its size. */
  private rest(context: number, bucket: number, q: number): number {
    const { io } = this.p;
    const at = context * 3 + Math.min(bucket, 2);
    if (io.bit(this.zero, at, q === 0 ? 0 : 1) === 0) {
      return 0;
    }
    const negative = io.bit(this.sign, context, q < 0 ? 1 : 0);
    const m = this.size(bucket, Math.abs(q));
    return negative === 1 ? -m : m;
  }

  /** What a context has been off by, folded into its correction (as
   *  JPEG-LS does it: integers, no division). */
  private learn(context: number, q: number): void {
    let off = this.off[context] + q * this.step;
    let seen = this.seen[context];
    if (seen === RESET) {
      off >>= 1;
      seen >>= 1;
    }
    seen += 1;
    if (off <= -seen) {
      this.fix[context] -= 1;
      off = Math.max(off + seen, 1 - seen);
    } else if (off > 0) {
      this.fix[context] += 1;
      off = Math.min(off - seen, 0);
    }
    this.off[context] = off;
    this.seen[context] = seen;
  }

  /** The rest of `value` against `predicted`, in steps, mirrored by
   *  `mirror`: the nearest step, so the texel lands within `near`. */
  private steps(value: number, predicted: number, mirror: number): number {
    const r = mirror * (value - predicted);
    if (this.near === 0) {
      return r;
    }
    return r >= 0
      ? Math.floor((r + this.near) / this.step)
      : -Math.floor((this.near - r) / this.step);
  }

  /** One texel: `a` west, `b` north, `c` north-west, `d` north-east. */
  private texel(
    at: number,
    x: number,
    a: number,
    b: number,
    c: number,
    d: number
  ): void {
    const q1 = this.grade(d - b);
    const q2 = this.grade(b - c);
    const q3 = this.grade(c - a);
    const code = q1 * 81 + q2 * 9 + q3;
    // (the first grade that is not zero has the code's sign)
    const mirror = code < 0 ? -1 : 1;
    const context = mirror * code;
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    let predicted = a + b - c;
    if (c >= high) {
      predicted = low;
    } else if (c <= low) {
      predicted = high;
    }
    predicted = clamped(predicted + mirror * this.fix[context]);
    const bucket = ENERGY[this.here[x] + this.above[x + 1]];
    const { source } = this.p;
    const q = this.rest(
      context,
      bucket,
      source ? this.steps(source[at], predicted, mirror) : 0
    );
    this.p.data[at] = clamped(predicted + mirror * q * this.step);
    this.here[x + 1] = Math.min(31, Math.abs(q));
    this.learn(context, q);
  }

  /** How many texels from `at` on lie within `near` of `flat` in the
   *  baked row, up to `most` (the encoder's). */
  private flatFor(at: number, most: number, flat: number): number {
    const { channels, source } = this.p;
    if (!source) {
      return 0;
    }
    let length = 0;
    while (
      length < most &&
      Math.abs(source[at + length * channels] - flat) <= this.near
    ) {
      length += 1;
    }
    return length;
  }

  /** Flat ground from `x` on (its four neighbours are one value): a run
   *  of that value; hands back the texels it covered. */
  private flat(at: number, x: number, value: number): number {
    const { channels, data, io, width } = this.p;
    const length = runLength(io, this.run, this.flatFor(at, width - x, value));
    for (let i = 0; i < length; i += 1) {
      data[at + i * channels] = value;
    }
    this.here.fill(0, x + 1, x + 1 + length);
    return length;
  }

  row(y: number): void {
    const { channel, channels, data, width } = this.p;
    const stride = width * channels;
    const first = y * stride + channel;
    const swap = this.above;
    this.above = this.here;
    this.here = swap;
    this.here[0] = 0;
    const up = y > 0;
    let x = 0;
    while (x < width) {
      let at = first + x * channels;
      let a = 0;
      if (x > 0) {
        a = data[at - channels];
      } else if (up) {
        a = data[at - stride];
      }
      let b = up ? data[at - stride] : a;
      let c = up && x > 0 ? data[at - stride - channels] : b;
      let d = up && x < width - 1 ? data[at - stride + channels] : b;
      if (a === b && b === c && c === d) {
        x += this.flat(at, x, a);
        if (x >= width) {
          break;
        }
        // the texel that ends the run, under its own neighbours
        at = first + x * channels;
        b = up ? data[at - stride] : a;
        c = up && x > 0 ? data[at - stride - channels] : b;
        d = up && x < width - 1 ? data[at - stride + channels] : b;
      }
      this.texel(at, x, a, b, c, d);
      x += 1;
    }
  }
}
