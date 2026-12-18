/**
 * The writing end of the range coder (range-coder.ts has the scheme and
 * the reading end): the build's alone. No THREE, no DOM.
 */
import { RATE, SCALE_BITS, TOP } from "./range-coder";
import type { BitCoder } from "./range-coder";

/** Writes bits; `finish` hands the stream back. */
export class RangeEncoder implements BitCoder {
  readonly writes = true;
  /** the stream so far (grown by doubling) */
  private out = new Uint8Array(1 << 16);
  private length = 0;
  /** the low end of the interval: up to 40 bits, exact in a double */
  private low = 0;
  private range = 0xff_ff_ff_ff;
  /** the byte held back until no carry can reach it, and the 0xff bytes
   *  after it that a carry would turn over */
  private cache = 0;
  private pending = 1;

  private push(byte: number): void {
    if (this.length === this.out.length) {
      const grown = new Uint8Array(this.out.length * 2);
      grown.set(this.out);
      this.out = grown;
    }
    this.out[this.length] = byte;
    this.length += 1;
  }

  /** Moves the top byte of `low` out, carrying into the bytes held back. */
  private shiftLow(): void {
    if (this.low < 0xff_00_00_00 || this.low >= 2 ** 32) {
      const carry = this.low >= 2 ** 32 ? 1 : 0;
      let held = this.cache;
      while (this.pending > 0) {
        this.push((held + carry) & 0xff);
        held = 0xff;
        this.pending -= 1;
      }
      this.cache = Math.floor(this.low / TOP) & 0xff;
    }
    this.pending += 1;
    this.low = (this.low % TOP) * 256;
  }

  bit(probs: Uint16Array, at: number, bit: number): number {
    const p = probs[at];
    const bound = (this.range >>> SCALE_BITS) * p;
    if (bit === 0) {
      this.range = bound;
      probs[at] = p + (((1 << SCALE_BITS) - p) >> RATE);
    } else {
      this.low += bound;
      this.range -= bound;
      probs[at] = p - (p >> RATE);
    }
    while (this.range < TOP) {
      this.range = (this.range * 256) >>> 0;
      this.shiftLow();
    }
    return bit;
  }

  direct(value: number, count: number): number {
    for (let i = count - 1; i >= 0; i -= 1) {
      this.range >>>= 1;
      if ((value >>> i) & 1) {
        this.low += this.range;
      }
      while (this.range < TOP) {
        this.range = (this.range * 256) >>> 0;
        this.shiftLow();
      }
    }
    return value;
  }

  /** The stream, ended so that the decoder reads every bit back. */
  finish(): Uint8Array<ArrayBuffer> {
    for (let i = 0; i < 5; i += 1) {
      this.shiftLow();
    }
    return this.out.slice(0, this.length);
  }
}
