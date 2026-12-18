import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import { decodeGreyPng } from "../lib/city/png-raster";
import { isRasterPack, unpackRaster } from "../lib/city/raster-pack";
import { tileArtifacts } from "../lib/city/tile";
import type { TileArtifactKind } from "../lib/city/tile";
import { RASTER_WIRE, wireRaster } from "./raster-wire";

/** A grey PNG as the bakes write one. */
async function png(
  data: Uint8Array,
  width: number,
  height: number
): Promise<Uint8Array> {
  return await sharp(data, { raw: { width, height, channels: 1 } })
    .toColourspace("b-w")
    .png({ compressionLevel: 6, palette: false })
    .toBuffer();
}

/** The raster a wire holds, whichever it is. */
const decoded = async (bytes: Uint8Array) =>
  isRasterPack(bytes) ? await unpackRaster(bytes) : await decodeGreyPng(bytes);

function furthest(a: Uint8Array, b: Uint8Array): number {
  let most = 0;
  for (let i = 0; i < a.length; i += 1) {
    most = Math.max(most, Math.abs(a[i] - b[i]));
  }
  return most;
}

/** Two interleaved channels: a distance field and a noisy slope. */
function soft(width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const d = Math.hypot(x - width / 2, y - height / 2) - width / 4;
      out[2 * (y * width + x)] = Math.max(0, Math.min(255, 128 + 20 * d));
      out[2 * (y * width + x) + 1] = (x * 3 + y * 2 + ((x * y) % 3)) & 255;
    }
  }
  return out;
}

/** Four interleaved channels of ids in blocks. */
function ids(width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const block = Math.floor(x / 13) + 7 * Math.floor(y / 9);
      out.set(
        [block % 11, (block * 37) % 256, (block * 91) % 256, block % 3],
        4 * (y * width + x)
      );
    }
  }
  return out;
}

describe("a raster as it travels", () => {
  test("a soft raster goes as a pack, each channel within its `near`", async () => {
    const source = soft(96, 80);
    const wire = await wireRaster(await png(source, 192, 80), {
      channels: 2,
      near: [1, 2],
    });
    expect(isRasterPack(wire)).toBe(true);
    const back = await decoded(wire);
    expect([back.width, back.height]).toEqual([192, 80]);
    let first = 0;
    let second = 0;
    for (let i = 0; i < source.length; i += 2) {
      first = Math.max(first, Math.abs(source[i] - back.data[i]));
      second = Math.max(second, Math.abs(source[i + 1] - back.data[i + 1]));
    }
    expect(first).toBeLessThanOrEqual(1);
    expect(second).toBeLessThanOrEqual(2);
  });

  test("an exact raster arrives exactly, as the smallest of its forms", async () => {
    const source = ids(120, 90);
    const baked = await png(source, 480, 90);
    const wire = await wireRaster(baked, { channels: 4 });
    expect(wire.length).toBeLessThanOrEqual(baked.length);
    const back = await decoded(wire);
    expect([back.width, back.height]).toEqual([480, 90]);
    expect(furthest(source, back.data)).toBe(0);
  });

  test("a PNG it writes is one the viewer's decoder reads", async () => {
    // noise in four channels: no pack beats a stored PNG by much, and the
    // candidates this module deflates itself must decode
    const source = Uint8Array.from(
      { length: 64 * 48 * 4 },
      (_, i) => (Math.imul(i, 2_654_435_761) >>> 24) & 255
    );
    const wire = await wireRaster(await png(source, 256, 48), { channels: 4 });
    const back = await decoded(wire);
    expect(furthest(source, back.data)).toBe(0);
  });

  test("a raster of another shape than its wire is refused", async () => {
    await expect(
      wireRaster(await png(new Uint8Array(30), 5, 6), { channels: 2 })
    ).rejects.toThrow("is not 2 channels of grey");
  });

  test("every raster the tiles publish has its wire, and only rasters do", () => {
    const artifacts = tileArtifacts("t");
    const rasters = (Object.keys(artifacts) as TileArtifactKind[]).filter(
      (kind) => artifacts[kind].file.endsWith(".png")
    );
    expect(Object.keys(RASTER_WIRE).toSorted()).toEqual(rasters.toSorted());
    for (const wire of Object.values(RASTER_WIRE)) {
      expect(wire.near?.length ?? wire.channels).toBe(wire.channels);
    }
  });
});
