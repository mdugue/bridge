import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DRESDEN } from "../../sites/dresden";
import { decodeGreyPng } from "./png-raster";
import {
  isRasterPack,
  writeRasterPack,
  rasterPackHeader,
  unpackRaster,
} from "./raster-pack";
import type { PlanePack } from "./raster-pack";
import { siteDataDir, tileIds } from "./tile";

const EXACT_LABELS: PlanePack = { mode: "labels", near: 0 };
const EXACT_SOFT: PlanePack = { mode: "soft", near: 0 };

/** The furthest any byte of `b` is from `a`'s. */
function furthest(a: Uint8Array, b: Uint8Array): number {
  let most = 0;
  for (let i = 0; i < a.length; i += 1) {
    most = Math.max(most, Math.abs(a[i] - b[i]));
  }
  return most;
}

/** A field with slopes, a plateau at each end of the range, and noise. */
function field(width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const wave = 128 + 150 * Math.sin(x / 9) * Math.cos(y / 13);
      const noise = ((x * 7919 + y * 104_729) % 5) - 2;
      out[y * width + x] = Math.max(0, Math.min(255, Math.round(wave + noise)));
    }
  }
  return out;
}

/** Patches of ids with straight and diagonal borders. */
function patches(width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      out[y * width + x] =
        (Math.floor(x / 11) * 3 + Math.floor((x + y) / 17) * 5) % 9;
    }
  }
  return out;
}

describe("the raster pack", () => {
  test("an exact plane comes back as it went in, in either mode", async () => {
    for (const source of [field(67, 41), patches(67, 41)]) {
      for (const plane of [EXACT_LABELS, EXACT_SOFT]) {
        const pack = writeRasterPack(source, 67, 41, [plane]);
        expect(isRasterPack(pack)).toBe(true);
        const back = await unpackRaster(pack);
        expect([back.width, back.height]).toEqual([67, 41]);
        expect(furthest(source, back.data)).toBe(0);
      }
    }
  });

  test("a soft plane lands within its `near` of every baked value, never further", async () => {
    const source = field(128, 96);
    const exact = writeRasterPack(source, 128, 96, [EXACT_SOFT]).length;
    let before = exact;
    for (const near of [1, 2, 3]) {
      const pack = writeRasterPack(source, 128, 96, [{ mode: "soft", near }]);
      const back = await unpackRaster(pack);
      expect(furthest(source, back.data)).toBe(near);
      // each step of `near` buys bytes
      expect(pack.length).toBeLessThan(before);
      before = pack.length;
    }
  });

  test("channels are planes of their own, interleaved again on the way out", async () => {
    const width = 40;
    const height = 30;
    const a = patches(width, height);
    const b = field(width, height);
    const source = new Uint8Array(width * height * 2);
    for (let i = 0; i < width * height; i += 1) {
      source[2 * i] = a[i];
      source[2 * i + 1] = b[i];
    }
    const pack = writeRasterPack(source, width, height, [
      EXACT_LABELS,
      { mode: "soft", near: 2 },
    ]);
    expect(rasterPackHeader(pack)).toEqual({
      width,
      height,
      planes: [EXACT_LABELS, { mode: "soft", near: 2 }],
    });
    const back = await unpackRaster(pack);
    // a PNG of the raster is `channels` times as wide as its texels
    expect([back.width, back.height]).toEqual([width * 2, height]);
    for (let i = 0; i < width * height; i += 1) {
      expect(back.data[2 * i]).toBe(a[i]);
      expect(Math.abs(back.data[2 * i + 1] - b[i])).toBeLessThanOrEqual(2);
    }
  });

  test("channels that change together cost less joined to one label plane", async () => {
    const width = 96;
    const height = 80;
    // four channels with one outline: an id, and three codes of it
    const id = patches(width, height);
    const source = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      source.set([id[i], (id[i] * 37) & 255, 255 - id[i], id[i] >> 1], 4 * i);
    }
    const joined: PlanePack = { mode: "joined", near: 0 };
    const together = writeRasterPack(source, width, height, [
      EXACT_LABELS,
      joined,
      joined,
      joined,
    ]);
    const apart = writeRasterPack(source, width, height, [
      EXACT_LABELS,
      EXACT_LABELS,
      EXACT_LABELS,
      EXACT_LABELS,
    ]);
    expect(together.length).toBeLessThan(apart.length * 0.6);
    for (const pack of [together, apart]) {
      const back = await unpackRaster(pack);
      expect(furthest(source, back.data)).toBe(0);
    }
    // a soft plane between two label groups keeps them apart
    const mixed = writeRasterPack(source, width, height, [
      EXACT_LABELS,
      joined,
      { mode: "soft", near: 0 },
      EXACT_LABELS,
    ]);
    const back = await unpackRaster(mixed);
    expect(furthest(source, back.data)).toBe(0);
    expect(() =>
      writeRasterPack(source, width, height, [
        joined,
        EXACT_LABELS,
        EXACT_LABELS,
        EXACT_LABELS,
      ])
    ).toThrow("joined to no label plane");
  });

  test("flat ground costs next to nothing", () => {
    const flat = new Uint8Array(512 * 512).fill(7);
    for (const plane of [EXACT_LABELS, EXACT_SOFT]) {
      expect(writeRasterPack(flat, 512, 512, [plane]).length).toBeLessThan(700);
    }
  });

  test("the slices and the whole decode alike", async () => {
    const source = field(700, 600);
    const pack = writeRasterPack(source, 700, 600, [{ mode: "soft", near: 1 }]);
    const sliced = await unpackRaster(pack);
    const whole = await unpackRaster(pack, false);
    expect(furthest(sliced.data, whole.data)).toBe(0);
  });

  test("what is no pack is refused", () => {
    expect(isRasterPack(Uint8Array.of(137, 80, 78, 71))).toBe(false);
    expect(() => rasterPackHeader(Uint8Array.of(137, 80, 78, 71))).toThrow(
      "not a raster pack"
    );
    expect(() =>
      writeRasterPack(new Uint8Array(10), 3, 3, [EXACT_SOFT])
    ).toThrow("are not 3 × 3 × 1");
  });
});

describe("the reference site's rasters", () => {
  const tile = tileIds(DRESDEN)[0];
  const at = (kind: string) =>
    path.join(
      process.cwd(),
      siteDataDir(DRESDEN),
      "dlm",
      `${kind}_${tile}.png`
    );

  test.skipIf(!existsSync(at("svf")))(
    "the sky view packs to half of its PNG within two steps",
    async () => {
      const png = readFileSync(at("svf"));
      const { data, width, height } = await decodeGreyPng(png);
      const pack = writeRasterPack(data, width, height, [
        { mode: "soft", near: 2 },
      ]);
      expect(pack.length).toBeLessThan(png.length * 0.55);
      const back = await unpackRaster(pack, false);
      expect(furthest(data, back.data)).toBe(2);
    }
  );

  test.skipIf(!existsSync(at("landcover")))(
    "the class raster arrives exactly",
    async () => {
      const { data, width, height } = await decodeGreyPng(
        readFileSync(at("landcover"))
      );
      // (a quarter of it: the test's time)
      const part = data.subarray(0, width * (height / 4));
      const pack = writeRasterPack(part, width, height / 4, [EXACT_LABELS]);
      const back = await unpackRaster(pack, false);
      expect(furthest(part, back.data)).toBe(0);
    }
  );
});
