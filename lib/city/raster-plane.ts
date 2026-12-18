/**
 * What the two kinds of plane of a raster pack share (raster-pack.ts has
 * the pack and its reasons): the plane both ends walk, and a run's length
 * as both kinds code it. No THREE, no DOM.
 */
import type { BitCoder } from "./range-coder";

/** How a plane is coded (raster-pack.ts); `joined`: with the label plane
 *  before it, as one texel of several bytes. */
export type PlaneMode = "joined" | "labels" | "soft";

export interface PlanePack {
  mode: PlaneMode;
  /** the furthest a soft texel may arrive from its baked value (0: exact) */
  near: number;
}

/** One plane of an interleaved raster, as both ends walk it. */
export interface Plane {
  /** this plane's channel */
  channel: number;
  channels: number;
  /** the raster as decoded so far (the encoder's: as the decoder will
   *  have it) */
  data: Uint8Array;
  height: number;
  io: BitCoder;
  /** the baked values (the encoder's alone) */
  source?: Uint8Array;
  /** texels a row */
  width: number;
}

/** A plane's coder: one row at a time, top to bottom. */
export interface PlaneCoder {
  row: (y: number) => void;
}

/** The contexts a run's length is coded under (`runLength`). */
export const RUN_CONTEXTS = 16;

/** A run's length (≥ 0): the bit length of `length + 1` in unary under
 *  `probs`, the bits below its leading one as they are. */
export function runLength(
  io: BitCoder,
  probs: Uint16Array,
  length: number
): number {
  const wanted = 31 - Math.clz32(length + 1);
  let k = 0;
  while (k < RUN_CONTEXTS - 1 && io.bit(probs, k, k < wanted ? 1 : 0) === 1) {
    k += 1;
  }
  const rest = k > 0 ? io.direct((length + 1) & ((1 << k) - 1), k) : 0;
  return ((1 << k) | rest) - 1;
}
