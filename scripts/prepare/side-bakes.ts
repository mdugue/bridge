/**
 * The side files step 1 of scripts/prepare-data.ts bakes (side-files.ts
 * publishes the rest as they are): the colony crops, the downsampled
 * class rasters and the other rasters, packed (scripts/pack-raster.ts),
 * and each of them as it travels (`publishRaster`: a raster pack where
 * that is smaller, raster-wire.ts). Their entries name this module
 * (bake-entries.ts `colonies`, `classRaster`, `packedRaster`,
 * `rasterWire`), which imports no other step: a change to the lines
 * re-bakes none of them.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isRasterPack } from "../../lib/city/raster-pack";
import { sideFileSource, tileArtifacts } from "../../lib/city/tile";
import type { TileArtifact, TileArtifactKind } from "../../lib/city/tile";
import { BAKE_ENTRIES } from "../bake-entries";
import { cropColonyRaster } from "../crop-raster";
import type { ColonyCrop } from "../crop-raster";
import {
  downsampleClassRaster,
  downsampleInterleaved,
} from "../downsample-raster";
import { packRaster } from "../pack-raster";
import { RASTER_WIRE, wireRaster } from "../raster-wire";
import {
  SITE,
  at,
  cacheKey,
  cached,
  log,
  parse,
  publish,
  utf8,
} from "./context";

/** The extension a raster pack is published under (a PNG keeps its own). */
export const RASTER_PACK_EXT = ".rpk";

/**
 * A raster of `kind` published as it travels (raster-wire.ts): `png` is
 * the raster as packed (scripts/pack-raster.ts: the texels the viewer is
 * to read), `file` its name in the artifact table. A pack is
 * published under `RASTER_PACK_EXT`, anything else under `file`'s own
 * name; a kind the table of wires does not name goes as it is.
 */
export async function publishRaster(
  kind: TileArtifactKind,
  file: string,
  png: Uint8Array
): Promise<string> {
  const wire = RASTER_WIRE[kind];
  if (!wire) {
    return publish(file, png);
  }
  const key = cacheKey(
    [],
    BAKE_ENTRIES.rasterWire,
    createHash("sha1").update(png).digest("hex"),
    wire
  );
  const bytes = await cached(
    `${file}.wire`,
    key,
    async () => await wireRaster(png, wire)
  );
  return publish(
    isRasterPack(bytes) ? file.replace(/\.png$/u, RASTER_PACK_EXT) : file,
    bytes
  );
}

/**
 * The colony raster cropped to its colonies, and the half-resolution twin
 * phones read (`cultivatedLow`), with their published names; a tile
 * without a colony publishes neither.
 */
export async function publishColonies(
  tile: string,
  file: string
): Promise<{
  crop: ColonyCrop;
  cultivatedRaster: string;
  cultivatedLow: string;
} | null> {
  const src = at(sideFileSource(SITE, file));
  const key = cacheKey([src], BAKE_ENTRIES.colonies);
  const lowFile = tileArtifacts(tile).cultivatedLow.file;
  const cropFile = file.replace(/\.png$/u, ".crop.json");
  let cropping: ReturnType<typeof cropColonyRaster> | null = null;
  const cut = async () => {
    cropping ??= cropColonyRaster(src);
    return await cropping;
  };
  const crop = parse(
    await cached(cropFile, key, async () => {
      const cropped = await cut();
      return utf8(cropped?.crop ?? null);
    })
  ) as ColonyCrop | null;
  if (!crop) {
    log(`no colony on ${tile}, skipping ${file}`);
    return null;
  }
  const full = await cached(file, key, async () => {
    const cropped = await cut();
    return cropped?.full ?? new Uint8Array();
  });
  const low = await cached(lowFile, key, async () => {
    const cropped = await cut();
    return cropped?.low ?? new Uint8Array();
  });
  // the full raster first: the manifest lists the files in publish order
  const cultivatedRaster = await publishRaster("cultivatedRaster", file, full);
  return {
    crop,
    cultivatedLow: await publishRaster("cultivatedLow", lowFile, low),
    cultivatedRaster,
  };
}

/** A raster downsampled to the size the artifact table names
 *  (lib/city/tile.ts), published: a class raster, or one of `channels`
 *  interleaved bytes a texel. */
export async function publishClassRaster(
  kind: TileArtifactKind,
  file: string,
  src: string,
  raster: number,
  channels?: 2 | 4
): Promise<string> {
  const key = cacheKey([src], BAKE_ENTRIES.classRaster, channels ?? 1);
  const bytes = await cached(
    file,
    key,
    async () =>
      await packRaster(
        channels
          ? await downsampleInterleaved(src, raster, channels)
          : await downsampleClassRaster(src, raster),
        { channels }
      )
  );
  return await publishRaster(kind, file, bytes);
}

/** A committed raster packed as its row in the artifact table says
 *  (scripts/pack-raster.ts), published as it travels. */
export async function publishPackedRaster(
  kind: TileArtifactKind,
  { file, pack }: TileArtifact,
  src: string
): Promise<string> {
  const key = cacheKey(
    [src],
    BAKE_ENTRIES.packedRaster,
    JSON.stringify(pack ?? {})
  );
  const bytes = await cached(
    file,
    key,
    async () => await packRaster(readFileSync(src), pack)
  );
  return await publishRaster(kind, file, bytes);
}
