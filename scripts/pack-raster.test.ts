import { expect, test } from "bun:test";
import sharp from "sharp";
import { decodeGreyPng } from "../lib/city/png-raster";
import type { GreyRaster } from "../lib/city/png-raster";
import { halved, packGrey, packRaster } from "./pack-raster";

/** `channels` smooth fields of their own, interleaved, `size`² texels. */
function fields(size: number, channels: number): GreyRaster {
  const data = new Uint8Array(size * size * channels);
  for (let i = 0; i < data.length; i += 1) {
    const c = i % channels;
    const x = Math.floor(i / channels) % size;
    const y = Math.floor(i / channels / size);
    data[i] = (c * 60 + x * (c + 1) + 3 * y) % 256;
  }
  return { data, width: size * channels, height: size };
}

test("a packed raster reads back byte for byte, planes interleaved", async () => {
  for (const channels of [1, 2, 4]) {
    const raster = fields(48, channels);
    expect(await decodeGreyPng(packGrey(raster, channels))).toEqual(raster);
  }
  // ids that are noise to a filter
  const data = new Uint8Array(64 * 16).map((_, i) => [3, 90, 7, 250][i % 3]);
  const ids = { data, width: 64, height: 16 };
  expect(await decodeGreyPng(packGrey(ids, 4))).toEqual(ids);
});

test("channels taken apart pack smaller, and an image tool reads the file", async () => {
  const raster = fields(64, 4);
  const planes = packGrey(raster, 4);
  expect(planes.length).toBeLessThan(packGrey(raster).length);
  const meta = await sharp(planes).metadata();
  expect([meta.width, meta.height]).toEqual([64, 256]);
});

test("rounding moves a value by a step at most and keeps the end it counts from", async () => {
  const data = new Uint8Array(256).map((_, i) => i);
  const source = packGrey({ data, width: 256, height: 1 });
  for (const from of [0, 255] as const) {
    const round = { from, step: 4 };
    const out = await decodeGreyPng(await packRaster(source, { round }));
    expect(out.data[from]).toBe(from);
    for (const [i, v] of out.data.entries()) {
      expect(Math.abs(v - i)).toBeLessThanOrEqual(3);
      expect(Math.abs(v - from) % 4).toBe(0);
    }
  }
});

test("a halved raster is the mean of each block, a sky view that of its open ground", () => {
  const two = {
    data: Uint8Array.of(10, 200, 30, 100, 20, 0, 40, 100),
    width: 4,
    height: 2,
  };
  expect(halved(two, 2)).toEqual({
    data: Uint8Array.of(25, 100),
    width: 2,
    height: 1,
  });
  // a wall through the block: the texels under the roof do not count
  const wall = { data: Uint8Array.of(200, 10, 180, 0), width: 2, height: 2 };
  expect(halved(wall, 1, true).data).toEqual(Uint8Array.of(190));
});
