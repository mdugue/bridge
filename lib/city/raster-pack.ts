/**
 * The tiles' data rasters as they travel: each channel a plane of its own,
 * coded through the range coder (range-coder.ts) under contexts of its
 * decoded neighbours, in one of two ways.
 *
 * - `labels`: ids, bits and codes that must arrive exactly (the land
 *   cover's classes, the paving's ids and bearings). A texel is asked
 *   whether it is its western, northern, north-eastern or north-western
 *   neighbour, in that order; flat ground is a run length; anything else
 *   eight bits. Channels that change together are `joined` to one label
 *   plane and asked as one texel.
 * - `soft`: fields (distances, angles, shares of sky). A texel is
 *   predicted from its neighbours as JPEG-LS predicts it (the median of
 *   west, north and their plane), corrected by what its context has been
 *   off by, and the rest coded by its size. With `near` > 0 the rest is
 *   rounded to steps of 2·near + 1, so a texel arrives within `near` of
 *   the value baked, never further: the low bits of such a field are the
 *   bake's rounding and the laser's noise, and they are most of a PNG's
 *   bytes. `near` 0 is exact.
 *
 * `writeRasterPack` is the build's (scripts/raster-wire.ts);
 * `unpackRaster` hands the viewer the bytes a PNG of the same raster
 * decoded to (lib/city/png-raster.ts `GreyRaster`: the channels
 * interleaved, a row `channels` times as wide as its texels), so nothing
 * behind the decoder knows the difference. Integers only, the same on
 * both ends. No THREE, no DOM.
 */
import type { GreyRaster } from "./png-raster";
import { RangeDecoder } from "./range-coder";
import { RangeEncoder } from "./range-encoder";
import { LabelPlane } from "./raster-labels";
import type { Plane, PlaneCoder, PlaneMode, PlanePack } from "./raster-plane";
import { SoftPlane } from "./raster-soft";

export type { PlaneMode, PlanePack } from "./raster-plane";

/** "BRR1": a raster pack, version 1. */
const MAGIC = [0x42, 0x52, 0x52, 0x31];
const HEADER = 9;

/** Whether `bytes` are a raster pack (else a PNG, as the bakes write). */
export function isRasterPack(bytes: Uint8Array): boolean {
  return MAGIC.every((v, i) => bytes[i] === v);
}

// --- the container ------------------------------------------------------------

const MODES: readonly PlaneMode[] = ["labels", "soft", "joined"];

/** The coders of a raster's planes, in the channels' order: a soft plane
 *  or a label plane a channel, a label plane taking the channels joined
 *  to it along. */
function coders(
  planes: readonly PlanePack[],
  plane: (channel: number) => Plane
): PlaneCoder[] {
  const out: PlaneCoder[] = [];
  for (const [channel, pack] of planes.entries()) {
    if (pack.mode === "soft") {
      out.push(new SoftPlane(plane(channel), pack.near));
    } else if (pack.mode === "labels") {
      let span = 1;
      while (planes[channel + span]?.mode === "joined") {
        span += 1;
      }
      out.push(new LabelPlane(plane(channel), span));
    } else if (channel === 0 || planes[channel - 1].mode === "soft") {
      throw new Error("raster pack: a plane joined to no label plane");
    }
  }
  return out;
}

/**
 * A raster of `channels` interleaved bytes a texel (`source`: `width`
 * texels a row, `height` rows) as a pack, plane by plane as `planes` say.
 */
export function writeRasterPack(
  source: Uint8Array,
  width: number,
  height: number,
  planes: readonly PlanePack[]
): Uint8Array<ArrayBuffer> {
  const channels = planes.length;
  if (source.length !== width * height * channels) {
    throw new Error(
      `writeRasterPack: ${source.length} bytes are not ${width} × ${height} × ${channels}`
    );
  }
  if (width > 0xff_ff || height > 0xff_ff || channels > 255) {
    throw new Error("writeRasterPack: larger than the header holds");
  }
  const io = new RangeEncoder();
  const data = new Uint8Array(source.length);
  for (const plane of coders(planes, (channel) => ({
    io,
    data,
    source,
    width,
    height,
    channels,
    channel,
  }))) {
    for (let y = 0; y < height; y += 1) {
      plane.row(y);
    }
  }
  const body = io.finish();
  const out = new Uint8Array(HEADER + 2 * channels + body.length);
  out.set(MAGIC);
  const view = new DataView(out.buffer);
  view.setUint16(4, width, true);
  view.setUint16(6, height, true);
  out[8] = channels;
  for (const [i, pack] of planes.entries()) {
    out[HEADER + 2 * i] = MODES.indexOf(pack.mode);
    out[HEADER + 2 * i + 1] = pack.near;
  }
  out.set(body, HEADER + 2 * channels);
  return out;
}

/** A pack's header: its size and how each plane is coded. */
export function rasterPackHeader(bytes: Uint8Array): {
  height: number;
  planes: PlanePack[];
  /** texels a row */
  width: number;
} {
  if (!isRasterPack(bytes)) {
    throw new Error("not a raster pack");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = bytes[8];
  const planes: PlanePack[] = [];
  for (let i = 0; i < channels; i += 1) {
    const mode = MODES[bytes[HEADER + 2 * i]];
    if (!mode) {
      throw new Error("raster pack: unknown plane mode");
    }
    planes.push({ mode, near: bytes[HEADER + 2 * i + 1] });
  }
  return {
    width: view.getUint16(4, true),
    height: view.getUint16(6, true),
    planes,
  };
}

/** Texels decoded between yields: a few milliseconds of work. */
const TEXELS_PER_SLICE = 160_000;

const yieldToFrame = async () =>
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * The raster a pack holds, as a PNG of it decoded: the channels
 * interleaved, `width` = texels × channels. With `sliced` the work yields
 * every few milliseconds, as the PNG decoder's does, so a raster decoded
 * on the scene's own thread never stalls a frame; a worker asks for it
 * whole.
 */
export async function unpackRaster(
  bytes: Uint8Array,
  sliced = true
): Promise<GreyRaster> {
  const { width, height, planes } = rasterPackHeader(bytes);
  const channels = planes.length;
  const data = new Uint8Array(width * height * channels);
  const io = new RangeDecoder(bytes, HEADER + 2 * channels);
  const rows = Math.max(1, Math.floor(TEXELS_PER_SLICE / width));
  for (const plane of coders(planes, (channel) => ({
    io,
    data,
    width,
    height,
    channels,
    channel,
  }))) {
    for (let y = 0; y < height; y += 1) {
      plane.row(y);
      if (sliced && (y + 1) % rows === 0) {
        await yieldToFrame();
      }
    }
  }
  return { width: width * channels, height, data };
}
