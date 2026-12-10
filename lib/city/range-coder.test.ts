import { expect, test } from "bun:test";
import { contexts, RangeDecoder } from "./range-coder";
import { RangeEncoder } from "./range-encoder";

/** A fixed stream of pseudo-random numbers in [0, 1). */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1_103_515_245) + 12_345) >>> 0;
    return s / 2 ** 32;
  };
}

/** `count` bits, a one with probability `p`, coded under four contexts
 *  with sixteen direct bits after each of the first thousand; the bytes
 *  and whether they decode to the same bits. */
function roundTrip(count: number, p: number) {
  const next = random(7);
  const bits = Array.from({ length: count }, () => (next() < p ? 1 : 0));
  const words = Array.from({ length: 1000 }, () => Math.floor(next() * 65_536));
  const enc = new RangeEncoder();
  const written = contexts(4);
  for (const [i, bit] of bits.entries()) {
    enc.bit(written, i & 3, bit);
    if (i < words.length) {
      enc.direct(words[i], 16);
    }
  }
  const bytes = enc.finish();
  const dec = new RangeDecoder(bytes);
  const read = contexts(4);
  let same = true;
  for (const [i, bit] of bits.entries()) {
    same &&= dec.bit(read, i & 3) === bit;
    if (i < words.length) {
      same &&= dec.direct(0, 16) === words[i];
    }
  }
  return { bytes, same };
}

test("what the encoder writes the decoder reads back, bit for bit", () => {
  for (const [count, p] of [
    [200_000, 0.02],
    [200_000, 0.5],
    [100_000, 0.97],
    [5, 0.5],
    [0, 0.5],
  ]) {
    expect(roundTrip(count, p).same).toBe(true);
  }
});

test("predictable bits cost a fraction of a bit each", () => {
  const count = 200_000;
  const p = 0.02;
  const entropy =
    (-(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)) * count) / 8;
  // the thousand 16-bit words go as they are
  const size = roundTrip(count, p).bytes.length - 2000;
  expect(size).toBeLessThan(entropy * 1.1);
  // deflate would need at least a bit a symbol: 25 000 bytes
  expect(size).toBeLessThan(count / 8 / 4);
});

test("a stream read past its end reads zeros, not garbage", () => {
  const dec = new RangeDecoder(new Uint8Array(3));
  const probs = contexts(1);
  expect(dec.bit(probs, 0)).toBe(0);
});
