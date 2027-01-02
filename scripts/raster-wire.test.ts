import { describe, expect, test } from "bun:test";
import { PLANES_CHUNK, decodeGreyPng } from "../lib/city/png-raster";
import { isRasterPack, unpackRaster } from "../lib/city/raster-pack";
import { tileArtifacts } from "../lib/city/tile";
import type { TileArtifactKind } from "../lib/city/tile";
import { packGrey } from "./pack-raster";
import { RASTER_WIRE, wireRaster } from "./raster-wire";

/** A grey PNG as the build packs one (its channels as planes where that is
 *  smaller). */
const png = (
  data: Uint8Array,
  width: number,
  height: number,
  channels = 1
): Uint8Array => packGrey({ data, height, width }, channels);

/** The same raster, its `count` channels as planes one below the other
 *  and the PNG saying so (`PLANES_CHUNK`), whatever `packGrey` would pick. */
function planesPng(
  data: Uint8Array,
  width: number,
  height: number,
  count: number
): Uint8Array {
  const plane = data.length / count;
  const laid = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 1) {
    laid[(i % count) * plane + Math.floor(i / count)] = data[i];
  }
  const plain = png(laid, width / count, height * count);
  const named = Buffer.concat([
    Buffer.from(PLANES_CHUNK),
    Uint8Array.of(count),
  ]);
  const ends = Buffer.alloc(8);
  ends.writeUInt32BE(1, 0);
  ends.writeUInt32BE(Bun.hash.crc32(named), 4);
  // after the signature and the header's chunk (8 + 25 bytes)
  return Buffer.concat([
    plain.subarray(0, 33),
    ends.subarray(0, 4),
    named,
    ends.subarray(4),
    plain.subarray(33),
  ]);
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
    const wire = await wireRaster(png(source, 192, 80, 2), {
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

  test("an exact raster arrives exactly, as the smaller of its forms", async () => {
    const source = ids(120, 90);
    const baked = png(source, 480, 90, 4);
    const wire = await wireRaster(baked, { channels: 4 });
    expect(wire.length).toBeLessThanOrEqual(baked.length);
    const back = await decoded(wire);
    expect([back.width, back.height]).toEqual([480, 90]);
    expect(furthest(source, back.data)).toBe(0);
  });

  test("a raster packed as planes is read as the viewer reads it", async () => {
    // noise in four channels: no pack beats a PNG of it by much, whichever
    // way it lies
    const source = Uint8Array.from(
      { length: 64 * 48 * 4 },
      (_, i) => (Math.imul(i, 2_654_435_761) >>> 24) & 255
    );
    const forms = [png(source, 256, 48, 4), planesPng(source, 256, 48, 4)];
    for (const baked of forms) {
      const wire = await wireRaster(baked, { channels: 4 });
      expect(wire.length).toBeLessThanOrEqual(baked.length);
      const back = await decoded(wire);
      expect(furthest(source, back.data)).toBe(0);
    }
  });

  test("a raster of another shape than its wire is refused", async () => {
    await expect(
      wireRaster(png(new Uint8Array(30), 5, 6), { channels: 2 })
    ).rejects.toThrow("is not 2 channels");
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
