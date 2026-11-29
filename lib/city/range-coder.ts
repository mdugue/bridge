/**
 * A binary adaptive range coder (the scheme LZMA made common): each bit is
 * coded against a probability that follows the bits seen under its context
 * so far, so a stream of mostly predictable decisions costs a fraction of
 * a bit each. The raster pack (raster-pack.ts) writes its residuals and
 * its class runs through it; deflate, which a PNG ends in, pays at least a
 * bit a symbol and knows no context.
 *
 * This module is the reading end and what both ends share; the writing
 * end is range-encoder.ts. Integers only, and the same integers in the
 * encoder and the decoder, so a stream decodes to the same bits on every
 * engine. No THREE, no DOM.
 */

/** A probability's scale: 11 bits (2048 = certain of a 0). */
export const SCALE_BITS = 11;
const HALF = 1 << (SCALE_BITS - 1);
/** How fast a probability follows its bits: a 32nd of the way each time. */
export const RATE = 5;
/** The range is topped up a byte at a time below this. */
export const TOP = 2 ** 24;

/** A set of contexts' probabilities, each starting undecided. */
export function contexts(count: number): Uint16Array {
  return new Uint16Array(count).fill(HALF);
}

/**
 * What the two ends share, so that a model is written once and read the
 * way it was written: `bit` and `direct` take the value to write and hand
 * back the value coded — the encoder its argument, the decoder what it
 * read (it ignores the argument).
 */
export interface BitCoder {
  /** One bit under the context `probs[at]`, which learns from it. */
  bit: (probs: Uint16Array, at: number, bit: number) => number;
  /** `count` bits of `value` as they are (a half each), highest first. */
  direct: (value: number, count: number) => number;
  /** whether this end writes (the values it is handed are real) */
  readonly writes: boolean;
}

/** Reads the bits a `RangeEncoder` wrote, under the same contexts. */
export class RangeDecoder implements BitCoder {
  readonly writes = false;
  private readonly bytes: Uint8Array;
  private at: number;
  private range = 0xff_ff_ff_ff;
  private code = 0;

  constructor(bytes: Uint8Array, from = 0) {
    this.bytes = bytes;
    // the first byte is the encoder's empty cache
    this.at = from + 1;
    for (let i = 0; i < 4; i += 1) {
      this.code = ((this.code << 8) | this.next()) >>> 0;
    }
  }

  private next(): number {
    const byte = this.at < this.bytes.length ? this.bytes[this.at] : 0;
    this.at += 1;
    return byte;
  }

  bit(probs: Uint16Array, at: number): number {
    const p = probs[at];
    const bound = (this.range >>> SCALE_BITS) * p;
    let bit = 0;
    if (this.code < bound) {
      this.range = bound;
      probs[at] = p + (((1 << SCALE_BITS) - p) >> RATE);
    } else {
      this.code -= bound;
      this.range -= bound;
      probs[at] = p - (p >> RATE);
      bit = 1;
    }
    while (this.range < TOP) {
      this.range = (this.range * 256) >>> 0;
      this.code = ((this.code << 8) | this.next()) >>> 0;
    }
    return bit;
  }

  direct(_value: number, count: number): number {
    let value = 0;
    for (let i = 0; i < count; i += 1) {
      this.range >>>= 1;
      let bit = 0;
      if (this.code >= this.range) {
        this.code -= this.range;
        bit = 1;
      }
      value = (value << 1) | bit;
      while (this.range < TOP) {
        this.range = (this.range * 256) >>> 0;
        this.code = ((this.code << 8) | this.next()) >>> 0;
      }
    }
    return value >>> 0;
  }
}
