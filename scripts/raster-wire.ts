/**
 * A packed raster as it travels (lib/city/raster-pack.ts has the pack and
 * its reasons): the PNG scripts/pack-raster.ts wrote, or — where the
 * viewer decodes it (`RasterWire`) and it is smaller — the raster pack of
 * the same texels. A soft raster (`near`) goes as a pack alone: that is
 * where its bytes go.
 *
 * `near` is a look decision, taken here in one table (`RASTER_WIRE`): how
 * far a texel of a soft field may arrive from its packed value. Every
 * other raster arrives exactly, the ones the artifact table halves and
 * rounds (`pack`, lib/city/tile.ts) among them: what they lose is decided
 * there, once. Build-time only; no DOM.
 */
import { decodeGreyPng } from "../lib/city/png-raster";
import { writeRasterPack } from "../lib/city/raster-pack";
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
 * How each raster kind travels. The soft one, and what `near` costs:
 *
 * - `edges` (5 cm a step): the road's edge within 1, 5 cm at the kerb and
 *   the lanes drawn from it; the meadow's edge within 2, which a lawn's
 *   soft border takes.
 *
 * Measured on the reference site's plates, not assumed: docs/data-pipeline.md,
 * "Packs on the wire". The sky view, the horizons and the greenness are
 * rounded where they are packed (`pack` in the artifact table) and arrive
 * as that left them: a second tolerance on top of the first would be a
 * picture nobody looked at.
 */
export const RASTER_WIRE: Partial<Record<TileArtifactKind, RasterWire>> = {
  landcover: { channels: 1 },
  landcoverLow: { channels: 1 },
  landcoverCoarse: { channels: 1 },
  ndvi: { channels: 1 },
  surface: { channels: 4 },
  surfaceFar: { channels: 4 },
  edges: { channels: 2, near: [1, 2] },
  edgesFar: { channels: 2, near: [1, 2] },
  sport: { channels: 4 },
  sportFar: { channels: 4 },
  svf: { channels: 1 },
  horizon: { channels: 4 },
  markings: { channels: 4 },
  markingsLow: { channels: 4 },
  cultivatedRaster: { channels: 2 },
  cultivatedLow: { channels: 2 },
};

// --- the pack -----------------------------------------------------------------

/** One channel of an interleaved raster. */
function planeOf(data: Uint8Array, channels: number, c: number): Uint8Array {
  const out = new Uint8Array(data.length / channels);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = data[i * channels + c];
  }
  return out;
}

/** The rows the ways of coding a raster's planes are tried on: a band
 *  across its middle tells them apart as well as the whole of it, in a
 *  fraction of the time. */
const TRIAL_ROWS = 512;

const EXACT_LABELS: PlanePack = { mode: "labels", near: 0 };
const JOINED: PlanePack = { mode: "joined", near: 0 };

/** `planes` with every label plane that follows a label plane joined to
 *  it: the channels asked as one texel. */
const joinedRuns = (planes: readonly PlanePack[]): PlanePack[] =>
  planes.map((plane, c) =>
    plane.mode === "labels" && c > 0 && planes[c - 1].mode !== "soft"
      ? JOINED
      : plane
  );

/**
 * How each plane is coded: a soft one as `near` says; the exact ones the
 * way that packs a band of the raster smallest — each alone as labels or
 * as a soft plane, the label planes among those joined, or all of them
 * joined (a paving's id, bearing and offset change together).
 */
function planesFor(
  data: Uint8Array,
  width: number,
  height: number,
  wire: RasterWire
): PlanePack[] {
  const rows = Math.min(height, TRIAL_ROWS);
  const from = Math.floor((height - rows) / 2) * width;
  const band = (c: number, of: number) =>
    planeOf(data, of, c).subarray(from, from + rows * width);
  const alone: PlanePack[] = [];
  const allJoined: PlanePack[] = [];
  for (let c = 0; c < wire.channels; c += 1) {
    const near = wire.near?.[c] ?? 0;
    if (near > 0) {
      alone.push({ mode: "soft", near });
      allJoined.push({ mode: "soft", near });
      continue;
    }
    const plane = band(c, wire.channels);
    const sizes = (["labels", "soft"] as const).map(
      (mode) => writeRasterPack(plane, width, rows, [{ mode, near: 0 }]).length
    );
    alone.push(sizes[0] <= sizes[1] ? EXACT_LABELS : { mode: "soft", near: 0 });
    allJoined.push(EXACT_LABELS);
  }
  // the whole band, its channels interleaved as the raster's are
  const whole = data.subarray(
    from * wire.channels,
    (from + rows * width) * wire.channels
  );
  let best = alone;
  let least = Number.POSITIVE_INFINITY;
  for (const planes of [alone, joinedRuns(alone), joinedRuns(allJoined)]) {
    const size = writeRasterPack(whole, width, rows, planes).length;
    if (size < least) {
      best = planes;
      least = size;
    }
  }
  return best;
}

/**
 * The raster of `png` (as scripts/pack-raster.ts wrote it) as it travels:
 * a raster pack or that PNG, whichever is smaller — the viewer tells them
 * apart by their first bytes (raster-pack.ts `isRasterPack`).
 */
export async function wireRaster(
  png: Uint8Array,
  wire: RasterWire
): Promise<Uint8Array> {
  const { data, width, height } = await decodeGreyPng(png);
  if (width % wire.channels !== 0) {
    throw new Error(
      `wireRaster: a raster ${width} bytes wide is not ${wire.channels} channels`
    );
  }
  const texels = width / wire.channels;
  const pack = writeRasterPack(
    data,
    texels,
    height,
    planesFor(data, texels, height, wire)
  );
  const soft = wire.near?.some((near) => near > 0);
  return soft || pack.length < png.length ? pack : png;
}
