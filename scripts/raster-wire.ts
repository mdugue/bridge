/**
 * A baked raster as it travels (lib/city/raster-pack.ts has the pack and
 * its reasons): the smallest of the PNG as baked, the same PNG deflated
 * harder with no filter or the row above as its predictor, and — where
 * the viewer decodes it (`RasterWire`) — the raster pack. A soft raster
 * (`near`) goes as a pack alone: that is where its bytes go.
 *
 * `near` is a look decision, taken here in one table (`RASTER_WIRE`): how
 * far a texel of each soft field may arrive from its baked value. Every
 * other raster arrives exactly. Build-time only; no DOM.
 */
import sharp from "sharp";
import { packRaster } from "../lib/city/raster-pack";
import type { PlanePack } from "../lib/city/raster-pack";
import type { TileArtifactKind } from "../lib/city/tile";

export interface RasterWire {
  /** the bytes a texel (the PNG is that many times as wide) */
  channels: 1 | 2 | 4;
  /** per channel, how far a texel may arrive from its baked value; none:
   *  every channel exactly */
  near?: readonly number[];
}

/**
 * How each raster kind travels. The soft ones, and what `near` costs:
 *
 * - `svf` (255 · the share of sky): 2 is 0.8 % of the sky, which the
 *   ground takes half of into its ambient light.
 * - `horizon` (angles: 0.18° a step in the far band, 0.35° in the near
 *   one): 2 is 0.35° and 0.7°, inside the ±0.8° band the shader fades a
 *   horizon's shadow over (lib/city/skyview.ts `HORIZON_SOFT_DEG`).
 * - `ndvi` (255 · the index): 2 is 0.8 % of the index.
 * - `edges` (5 cm a step): 1 is 5 cm at the kerb and the lawn's edge.
 */
export const RASTER_WIRE: Partial<Record<TileArtifactKind, RasterWire>> = {
  landcover: { channels: 1 },
  landcoverLow: { channels: 1 },
  landcoverCoarse: { channels: 1 },
  ndvi: { channels: 1, near: [2] },
  surface: { channels: 4 },
  surfaceFar: { channels: 4 },
  edges: { channels: 2, near: [1, 1] },
  edgesFar: { channels: 2, near: [1, 1] },
  sport: { channels: 4 },
  sportFar: { channels: 4 },
  svf: { channels: 1, near: [2] },
  horizon: { channels: 4, near: [2, 2, 2, 2] },
  markings: { channels: 4 },
  markingsLow: { channels: 4 },
  cultivatedRaster: { channels: 2 },
  cultivatedLow: { channels: 2 },
};

// --- PNG ----------------------------------------------------------------------

const SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(body, 8);
  view.setUint32(
    8 + body.length,
    Bun.hash.crc32(out.subarray(4, 8 + body.length))
  );
  return out;
}

/** libdeflate's levels: the one the filters are compared at, and the
 *  highest, which packs a paving raster a seventh smaller and takes fifty
 *  times as long (8 s for a 2048² one of four channels). */
const QUICK = 9;
const BEST = 12;

/** An 8-bit greyscale PNG of `rows` (each row its filter byte first),
 *  deflated at libdeflate's `level`. */
function greyPng(
  rows: Uint8Array,
  width: number,
  height: number,
  level: typeof BEST | typeof QUICK
): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  const deflated = Bun.deflateSync(rows as Uint8Array<ArrayBuffer>, {
    level,
    library: "libdeflate",
  });
  // a zlib stream: its two header bytes, the deflate, the Adler-32
  const zlib = new Uint8Array(deflated.length + 6);
  zlib.set([0x78, 0xda]);
  zlib.set(deflated, 2);
  new DataView(zlib.buffer).setUint32(
    deflated.length + 2,
    Bun.hash.adler32(rows)
  );
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", zlib),
    chunk("IEND", new Uint8Array()),
  ]);
}

/** How far above the smallest other form a quickly deflated PNG may lie
 *  and still be worth deflating at the highest level. */
const WORTH_BEST = 1.15;

/**
 * The raster as a PNG deflated harder than the bake's: under the filter
 * (none, or the row above) that deflates smaller at the quick level, and
 * at the highest one where that can still beat `other`, the smallest
 * form at hand.
 */
function hardPng(
  data: Uint8Array,
  width: number,
  height: number,
  other: number
): Uint8Array {
  let rows = filtered(data, width, height, 0);
  let quick = greyPng(rows, width, height, QUICK);
  const above = filtered(data, width, height, 2);
  const aboveQuick = greyPng(above, width, height, QUICK);
  if (aboveQuick.length < quick.length) {
    rows = above;
    quick = aboveQuick;
  }
  return quick.length < other * WORTH_BEST
    ? greyPng(rows, width, height, BEST)
    : quick;
}

/** The raster's rows under one PNG filter: 0 none, 2 the row above. */
function filtered(
  data: Uint8Array,
  width: number,
  height: number,
  filter: 0 | 2
): Uint8Array {
  const rows = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const to = y * (width + 1);
    rows[to] = filter;
    for (let x = 0; x < width; x += 1) {
      const above = filter === 2 && y > 0 ? data[(y - 1) * width + x] : 0;
      rows[to + 1 + x] = data[y * width + x] - above;
    }
  }
  return rows;
}

// --- the pack -----------------------------------------------------------------

/** One channel of an interleaved raster. */
function planeOf(data: Uint8Array, channels: number, c: number): Uint8Array {
  const out = new Uint8Array(data.length / channels);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = data[i * channels + c];
  }
  return out;
}

/** The rows a plane's two modes are tried on: a band across its middle
 *  tells them apart as well as the whole of it, in a fraction of the
 *  time. */
const TRIAL_ROWS = 512;

/** How each plane is coded: a soft one as `near` says, an exact one the
 *  way that packs a band of it smaller alone. */
function planesFor(
  data: Uint8Array,
  width: number,
  height: number,
  wire: RasterWire
): PlanePack[] {
  const rows = Math.min(height, TRIAL_ROWS);
  const from = Math.floor((height - rows) / 2) * width;
  const planes: PlanePack[] = [];
  for (let c = 0; c < wire.channels; c += 1) {
    const near = wire.near?.[c] ?? 0;
    if (near > 0) {
      planes.push({ mode: "soft", near });
      continue;
    }
    const band = planeOf(data, wire.channels, c).subarray(
      from,
      from + rows * width
    );
    const sizes = (["labels", "soft"] as const).map(
      (mode) => packRaster(band, width, rows, [{ mode, near: 0 }]).length
    );
    planes.push({ mode: sizes[0] <= sizes[1] ? "labels" : "soft", near: 0 });
  }
  return planes;
}

/**
 * The raster of `png` (8-bit grey, as the bakes write it) as it travels:
 * a raster pack or a PNG, whichever is smallest — the viewer tells them
 * apart by their first bytes (raster-pack.ts `isRasterPack`).
 */
export async function wireRaster(
  png: Uint8Array,
  wire: RasterWire
): Promise<Uint8Array> {
  const { data, info } = await sharp(png)
    .removeAlpha()
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  if (info.channels !== 1 || width % wire.channels !== 0) {
    throw new Error(
      `wireRaster: a ${width} × ${height} raster of ${info.channels} bands is not ${wire.channels} channels of grey`
    );
  }
  const texels = width / wire.channels;
  const pack = packRaster(
    data,
    texels,
    height,
    planesFor(data, texels, height, wire)
  );
  if (wire.near?.some((near) => near > 0)) {
    return pack;
  }
  const best = pack.length < png.length ? pack : png;
  const hard = hardPng(data, width, height, best.length);
  return hard.length < best.length ? hard : best;
}
