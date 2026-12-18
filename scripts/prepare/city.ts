/**
 * Step 2 of scripts/prepare-data.ts, the buildings: a tile's CityJSON with
 * its OSM facts, landmarks, scans and street-photo readings baked into the
 * footprints, the glTF of each quarter and its far twin, and the tile's
 * object table they share (bake-entries.ts `city`).
 */
import { existsSync } from "node:fs";
import type { z } from "zod";
import { parseBakeFile } from "../../lib/city/bake-file";
import type { BakeFile } from "../../lib/city/bake-file";
import {
  OBJECT_SOURCE_DOOR,
  OBJECT_SOURCE_PLINTH,
  withoutTrafficStructures,
} from "../../lib/city/city-mesh";
import { DOORS_FILE } from "../../lib/city/doors-file";
import { DORMERS_FILE } from "../../lib/city/dormers-file";
import { packFootprints } from "../../lib/city/footprint-pack";
import { withLandmarks } from "../../lib/city/landmark-lut";
import { MEASURED_ROOFS_FILE } from "../../lib/city/measured-roofs-file";
import { OSM_BUILDINGS_FILE } from "../../lib/city/osm-buildings-file";
import { PASSAGES_FILE } from "../../lib/city/passages-file";
import { PLINTHS_FILE } from "../../lib/city/plinths-file";
import { ROOF_COLOURS_FILE } from "../../lib/city/roof-colours-file";
import { SHOPFRONTS_FILE } from "../../lib/city/shopfronts-file";
import { SMALL_BUILDINGS_FILE } from "../../lib/city/small-buildings-file";
import { STRUCTURES_FILE } from "../../lib/city/structures-file";
import { onFormations } from "../../lib/city/track-formation";
import {
  FACADE_COLOURS_FILE,
  facadeColourSource,
} from "../../lib/city/facade-colours-file";
import { withPhotoColour } from "../../lib/city/photo-colour";
import { withPhotoGlass } from "../../lib/city/photo-glass";
import { WINDOWS_FILE } from "../../lib/city/windows-file";
import { cityMeshSourceFiles } from "../../lib/city/tile";
import { epsgToData } from "../../lib/city/frames";
import { tileExtentOf } from "../../lib/city/site";
import { FAR_CITY_SIMPLIFY } from "../../lib/city/tileset";
import type {
  BakedCityQuarter,
  CityContent,
  CityFiles,
} from "../../lib/city/tileset";
import type { CityJsonDocument } from "../../lib/city/types";
import { bakeCityMesh, cityMesh } from "../bake-city-mesh";
import type { BakedCityMesh } from "../city-bake";
import { BAKE_ENTRIES } from "../bake-entries";
import { simplifyGlb, writeMeshGlb, writeTableGlb } from "../tile-glb";
import { splitQuarters } from "../city-quarters";
import type { CityQuarter } from "../city-quarters";
import {
  HINT,
  SITE,
  TILES,
  at,
  cacheKey,
  cached,
  fail,
  gz,
  log,
  parse,
  publish,
  readJson,
  utf8,
} from "./context";
import { bedsIn, shapeDigest } from "./lines";
import { landmarkFile } from "./landmarks";
import { publishMesh } from "./mesh-wire";
import { sideFiles } from "./side-files";
import { offset, spawnFrame } from "./frame";
import { groundFile, heightOver } from "./ground";

// --- 2. content -----------------------------------------------------------------

/** A tile's source file as its schema describes it, or none (ADR 0059). */
function tileSource<S extends z.ZodType>(
  spec: BakeFile<S>,
  file: string
): z.infer<S> | undefined {
  return existsSync(at(file))
    ? parseBakeFile(spec, readJson(at(file)), file)
    : undefined;
}

function parseCity(
  tile: string,
  groundAt?: (x: number, y: number) => number | null
): BakedCityMesh {
  const src = cityMeshSourceFiles(SITE, tile);
  if (!existsSync(at(src.city))) {
    fail(`missing source file ${src.city}${HINT}`);
  }
  // a top a track runs on, lowered to its bed (lib/city/track-formation.ts)
  // (the bridges' slabs left out first: bakeCityMesh drops them anyway)
  const formed = onFormations(
    withoutTrafficStructures(readJson(at(src.city)) as CityJsonDocument),
    bedsIn(tile)
  );
  if (formed.lowered.length > 0) {
    log(
      `${tile}: ${formed.lowered.length} tops under tracks lowered to their beds`
    );
  }
  const { doc } = formed;
  const lowered = new Set(formed.lowered);
  const roofColours = tileSource(ROOF_COLOURS_FILE, src.roofColor);
  const osmDoc = tileSource(OSM_BUILDINGS_FILE, src.osmBuild);
  const osmLut = withLandmarks(osmDoc?.objects, landmarkFile(tile));
  const scan = tileSource(SMALL_BUILDINGS_FILE, src.smallBuild)?.features;
  const gaps = tileSource(STRUCTURES_FILE, src.structures)?.features;
  // a lowered top keeps its new height, not the scan's over it
  const measured = tileSource(
    MEASURED_ROOFS_FILE,
    src.measuredRoofs
  )?.features.filter((f) => !lowered.has(f.properties.id));
  const plinths = tileSource(PLINTHS_FILE, src.plinths)?.features;
  const doors = tileSource(DOORS_FILE, src.doors)?.features;
  const dormers = tileSource(DORMERS_FILE, src.dormers)?.features;
  const passages = tileSource(PASSAGES_FILE, src.passages)?.features;
  const shopfrontFile = tileSource(SHOPFRONTS_FILE, src.shopfronts);
  const shopfronts = shopfrontFile
    ? Object.values(shopfrontFile.buildings).flat()
    : undefined;
  const windowFile = tileSource(WINDOWS_FILE, src.windows);
  const windows = windowFile
    ? Object.values(windowFile.buildings).flat()
    : undefined;
  // the walls the street photos read as glass, where no source names one
  // and the hue they agree on, where OSM maps no colour
  const lut = withPhotoColour(
    withPhotoGlass(osmLut, windowFile),
    tileSource(FACADE_COLOURS_FILE, facadeColourSource(SITE, tile))
  );
  return bakeCityMesh(
    tile,
    doc,
    roofColours,
    tile === TILES[0] ? null : spawnFrame().matrix,
    lut,
    scan,
    osmDoc?.context ?? "render",
    gaps,
    measured,
    { doors, dormers, groundAt, passages, plinths, shopfronts, windows }
  );
}

/** The objects the far buildings leave out (column `source`): the doors,
 *  and the plinths with their cornices and eave bands — a few centimetres
 *  proud of their wall, nothing at the far level's distance (≥ 260 m), yet
 *  a third of the near level's triangles. Their rows stay in the table. */
const FAR_CITY_DROPPED: ReadonlySet<number> = new Set([
  OBJECT_SOURCE_DOOR,
  OBJECT_SOURCE_PLINTH,
]);

/** What the buildings' cache entry `city_<tile>.json` keeps besides the
 *  glTF: the top, and the quarters there are and their extents. */
interface CitySummary {
  maxZ: number;
  quarters: Pick<BakedCityQuarter, "extent" | "index">[];
}

export async function bakeCity(tile: string): Promise<{
  files: CityFiles;
  footprints: string;
  maxZ: number;
  quarters: BakedCityQuarter[];
}> {
  const src = cityMeshSourceFiles(SITE, tile);
  // the ground-floor windows clear the tile's fine ground
  const ground = await groundFile(tile);
  const inputs = [
    ground,
    at(src.city),
    at(src.roofColor),
    at(src.osmBuild),
    at(src.smallBuild),
    at(src.structures),
    at(src.landmarks),
    at(src.measuredRoofs),
    at(src.doors),
    at(src.passages),
    at(src.plinths),
    at(src.dormers),
    at(src.shopfronts),
    at(src.windows),
    at(facadeColourSource(SITE, tile)),
  ];
  const bake = BAKE_ENTRIES.city;
  // the beds reaching into the tile lower the tops the tracks run on
  const key = cacheKey(inputs, bake, offset, shapeDigest(bedsIn(tile)));
  let mesh: ReturnType<typeof cityMesh> | null = null;
  const built = () => {
    if (!mesh) {
      mesh = cityMesh(parseCity(tile, heightOver(tile, ground)));
      // the parse's documents and dressing, gone before the glb is written
      Bun.gc(true);
    }
    return mesh;
  };
  // the tile's extent in the data frame the mesh lies in
  const [minE, minN, maxE, maxN] = tileExtentOf(
    SITE.tiles[TILES.indexOf(tile)]
  );
  const low = epsgToData(minE, minN, offset);
  const high = epsgToData(maxE, maxN, offset);
  const bounds = [low.x, low.y, high.x, high.y] as const;
  /** the mesh cut into its quarters (`splitQuarters`), once */
  let split: CityQuarter[] | null = null;
  const quartersOf = () => {
    if (!split) {
      const { input } = built();
      const ensemble = input.table?.properties.ensemble;
      if (ensemble?.type !== "SCALAR") {
        throw new Error(`${tile}: the buildings' table has no ensemble`);
      }
      split = splitQuarters(input, ensemble.values, bounds);
    }
    return split;
  };
  // Packed, not JSON (lib/city/footprint-pack.ts): the minimap read 11 MB
  // of it at every start. Pre-gzipped like the glTF (static hosts do not
  // compress binary types).
  const footprintsFile = `footprints_${tile}.fpr.gz`;
  const footprints = publish(
    footprintsFile,
    await cached(footprintsFile, key, () =>
      gz(packFootprints(built().footprints))
    )
  );
  const summary = parse(
    await cached(`city_${tile}.json`, key, () =>
      utf8({
        maxZ: built().maxElevation,
        quarters: quartersOf().map((q) => ({
          extent: q.extent,
          index: q.index,
        })),
      } satisfies CitySummary)
    )
  ) as CitySummary;
  // The tile's object table, once for every building content of it: the
  // quarters and both their levels draw with the tile's feature ids.
  const objectsFile = `objects_${tile}.glb.gz`;
  // (as it travels: a mesh pack of that glb, mesh-wire.ts)
  const objects = await publishMesh(
    objectsFile,
    await cached(objectsFile, key, () => {
      const { table } = built().input;
      if (!table) {
        throw new Error(`${tile}: the buildings have no table`);
      }
      return gz(writeTableGlb(table));
    })
  );
  // The side files the buildings are dressed with are named on their
  // tiles in the tileset (lib/city/tileset.ts `CityFiles`), not in the
  // glb: a sky-view raster or a facade reading that changes re-bakes no
  // building. The facades' ambient light reads the terrain's sky-view
  // raster, their relief and tone what street photos saw of them.
  const svf = sideFiles.get(tile)?.svf;
  const facades = sideFiles.get(tile)?.facades;
  const files: CityFiles = {
    objects,
    ...(svf ? { svf } : {}),
    ...(facades ? { facades } : {}),
  };
  /** the objects the far buildings leave out, by feature id */
  let dropped: ((id: number) => boolean) | null = null;
  const farDrop = () => {
    if (!dropped) {
      const source = built().input.table?.properties.source;
      const values = source?.type === "SCALAR" ? source.values : null;
      dropped = (id) =>
        values !== null && FAR_CITY_DROPPED.has(values[id] ?? -1);
    }
    return dropped;
  };
  // each quarter's buildings as baked, all of them before any is
  // simplified
  const near: (Pick<BakedCityQuarter, "extent" | "index"> & {
    glb: Uint8Array;
    glbKey: string;
    name: string;
  })[] = [];
  for (const { extent, index } of summary.quarters) {
    const extras: CityContent = { kind: "city", tileId: tile };
    const name = `city_${tile}_q${index}.glb.gz`;
    const glbKey = cacheKey(
      inputs,
      bake,
      offset,
      shapeDigest(bedsIn(tile)),
      extras,
      index
    );
    const glb = await cached(name, glbKey, async () => {
      const quarter = quartersOf().find((q) => q.index === index);
      if (!quarter) {
        throw new Error(`${tile}: no quarter ${index} in its buildings`);
      }
      return gz(
        await writeMeshGlb({
          ...quarter.input,
          name: "city",
          extras: { ...extras },
          weld: true,
          // nothing reads the quarter after it: the far glb is made of the
          // glb
          owned: true,
        })
      );
    });
    near.push({ extent, glb, glbKey, index, name });
  }
  // the mesh, its quarters and the writers' copies, gone before the far
  // glbs are simplified: only the table's `source` column stays for them
  if (mesh) {
    farDrop();
  }
  mesh = null;
  split = null;
  Bun.gc(true);
  const quarters: BakedCityQuarter[] = [];
  for (const { extent, glb, glbKey, index, name } of near) {
    // the same buildings for far off: every vertex the shape does not
    // need dropped (lib/city/tileset.ts `FAR_CITY_SIMPLIFY`), and what
    // stands a few centimetres off a wall with them (`FAR_CITY_DROPPED`)
    const farName = `city_${tile}_q${index}_far.glb.gz`;
    const farGlb = await cached(
      farName,
      cacheKey(inputs, bake, glbKey, FAR_CITY_SIMPLIFY, [...FAR_CITY_DROPPED]),
      async () =>
        gz(
          await simplifyGlb(
            Bun.gunzipSync(glb as Uint8Array<ArrayBuffer>),
            FAR_CITY_SIMPLIFY,
            farDrop()
          )
        )
    );
    // each as it travels: a mesh pack of the glb (mesh-wire.ts)
    quarters.push({
      extent,
      far: await publishMesh(farName, farGlb),
      file: await publishMesh(name, glb),
      index,
    });
  }
  // the simplifier's copies (and a mesh a far glb parsed again), gone
  // before the tile's terrain is written
  mesh = null;
  split = null;
  dropped = null;
  Bun.gc(true);
  return { files, footprints, maxZ: summary.maxZ, quarters };
}
