/**
 * Writes the data rasters the viewer reads (lib/city/png-raster.ts) as small
 * as they go: 8-bit greyscale PNGs of the bytes a bake committed, for
 * scripts/prepare/side-bakes.ts. An image tool writes one PNG of a raster;
 * here a few are tried and the smallest is kept, unless a raster that is
 * quicker to read is about as small (`WORTH`):
 *
 * - each row through the filter that leaves the smallest residuals (smooth
 *   fields: distances, light), or no filter at all (ids and bits, whose
 *   differences mean nothing: the paving a third smaller);
 * - the channels interleaved as the GPU reads them, or as planes one below
 *   the other (`PLANES_CHUNK`; the decoder interleaves them again), so a
 *   filter compares like with like.
 *
 * A raster of measured light or vegetation may be halved (`halve`: what is
 * only ever drawn as a soft gradient) and rounded first (`round`: its last
 * bits are noise that no picture shows and no deflate packs).
 */
import { decodeGreyPng, PLANES_CHUNK, SIGNATURE } from "../lib/city/png-raster";
import type { GreyRaster } from "../lib/city/png-raster";
import type { TileArtifact } from "../lib/city/tile";

function u32(value: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value);
  return out;
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const named = Buffer.concat([Buffer.from(type, "latin1"), body]);
  return Buffer.concat([u32(body.length), named, u32(Bun.hash.crc32(named))]);
}

const deflated = (bytes: Uint8Array<ArrayBuffer>, level: 6 | 12): Uint8Array =>
  Bun.deflateSync(bytes, { level, library: "libdeflate" });

/** A zlib stream (RFC 1950) by libdeflate at its strongest. */
function zlib(bytes: Uint8Array<ArrayBuffer>): Uint8Array {
  const checksum = u32(Bun.hash.adler32(bytes));
  return Buffer.concat([
    Uint8Array.of(0x78, 0xda),
    deflated(bytes, 12),
    checksum,
  ]);
}

/** Paeth's predictor (PNG, 9.4). */
function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) {
    return left;
  }
  return pb <= pc ? up : upLeft;
}

/** The PNG filters' predictions from the bytes left, above and above left,
 *  by the filter's number. */
const PREDICT: readonly ((l: number, u: number, ul: number) => number)[] = [
  () => 0,
  (l) => l,
  (_, u) => u,
  (l, u) => (l + u) >> 1,
  paeth,
];

/** Every row as the filter `pick` allows with the smallest residuals. */
function filtered(
  { data, width, height }: GreyRaster,
  pick: readonly number[]
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array((width + 1) * height);
  const line = new Uint8Array(width);
  for (let y = 0; y < height; y += 1) {
    const at = y * width;
    const to = y * (width + 1);
    let least = Number.POSITIVE_INFINITY;
    for (const filter of pick) {
      const predict = PREDICT[filter];
      let sum = 0;
      for (let x = 0; x < width; x += 1) {
        const left = x > 0 ? data[at + x - 1] : 0;
        const up = y > 0 ? data[at + x - width] : 0;
        const upLeft = x > 0 && y > 0 ? data[at + x - width - 1] : 0;
        const rest = (data[at + x] - predict(left, up, upLeft)) & 255;
        line[x] = rest;
        sum += rest < 128 ? rest : 256 - rest;
      }
      if (sum < least) {
        least = sum;
        out[to] = filter;
        out.set(line, to + 1);
      }
    }
  }
  return out;
}

/** The interleaved raster's channels as planes, north to south. */
function planesOf(raster: GreyRaster, channels: number): GreyRaster {
  const width = raster.width / channels;
  const height = raster.height * channels;
  const data = new Uint8Array(raster.data.length);
  const plane = data.length / channels;
  for (let i = 0; i < plane; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      data[c * plane + i] = raster.data[i * channels + c];
    }
  }
  return { data, width, height };
}

function png(
  { width, height }: GreyRaster,
  planes: number,
  packed: Uint8Array
): Uint8Array {
  return Buffer.concat([
    Uint8Array.from(SIGNATURE),
    // 8 bits, greyscale, deflate, the five filters, not interlaced
    chunk(
      "IHDR",
      Buffer.concat([u32(width), u32(height), Uint8Array.of(8, 0, 0, 0, 0)])
    ),
    ...(planes > 1 ? [chunk(PLANES_CHUNK, Uint8Array.of(planes))] : []),
    chunk("IDAT", packed),
    chunk("IEND", new Uint8Array()),
  ]);
}

/** The filters tried, quickest to undo first: none, Up, the best of Sub, Up
 *  and Paeth (two to three times the work of Up). Average is left out:
 *  halving puts rounded values off their steps. */
const PICKS = [[0], [2], [1, 2, 4]];

/** How small, against the quicker one kept so far, a slower layout has to be:
 *  planes take a phone's worker two to four times as long to read. */
const WORTH = 0.95;

/** The raster as a small PNG `decodeGreyPng` reads back quickly. The layouts
 *  are ranked by a quick deflate, and the pick alone packed at the strongest,
 *  which takes ten times as long. */
export function packGrey(raster: GreyRaster, channels = 1): Uint8Array {
  let least = Number.POSITIVE_INFINITY;
  let best = { laid: raster, planes: 1, bytes: new Uint8Array() };
  for (const planes of new Set([1, channels])) {
    const laid = planes > 1 ? planesOf(raster, planes) : raster;
    for (const pick of PICKS) {
      const bytes = filtered(laid, pick);
      const size = deflated(bytes, 6).length;
      if (size < least * WORTH) {
        least = size;
        best = { laid, planes, bytes };
      }
    }
  }
  return png(best.laid, best.planes, zlib(best.bytes));
}

/** `v` on the nearest step counted from `from`, within a byte. */
function rounded(v: number, { from, step }: { from: number; step: number }) {
  const steps = Math.round((v - from) / step);
  const most = Math.floor(255 / step);
  return from + Math.max(-most, Math.min(most, steps)) * step;
}

/** Of a block's sky views, the ones of open ground: at least this share of
 *  the block's most open. */
const OPEN_SHARE = 0.6;

/**
 * The raster at half its texels a side: each the mean of a 2 × 2 block,
 * channel by channel. Of a sky view (`open`) the mean of the block's open
 * ground alone: a texel under a roof sees no sky, and would darken the foot
 * of the wall beside it.
 */
export function halved(
  { data, width, height }: GreyRaster,
  channels: number,
  open = false
): GreyRaster {
  const out = new Uint8Array(data.length / 4);
  const block = [0, 0, 0, 0];
  const right = channels;
  let to = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2 * channels) {
      for (let c = 0; c < channels; c += 1) {
        const at = y * width + x + c;
        block[0] = data[at];
        block[1] = data[at + right];
        block[2] = data[at + width];
        block[3] = data[at + width + right];
        const least = open ? Math.max(...block) * OPEN_SHARE : 0;
        const kept = block.filter((v) => v >= least);
        out[to] = Math.round(kept.reduce((a, b) => a + b, 0) / kept.length);
        to += 1;
      }
    }
  }
  return { data: out, height: height / 2, width: width / 2 };
}

/** `source` (a greyscale PNG of data) halved and rounded as `pack` says,
 *  and packed. */
export async function packRaster(
  source: Uint8Array,
  { channels, halve, round }: NonNullable<TileArtifact["pack"]> = {}
): Promise<Uint8Array> {
  let raster = await decodeGreyPng(source);
  if (halve) {
    raster = halved(raster, channels ?? 1, halve === "open");
  }
  if (round) {
    raster.data = raster.data.map((v) => rounded(v, round));
  }
  const packed = packGrey(raster, channels);
  return !(halve || round) && source.length <= packed.length ? source : packed;
}
