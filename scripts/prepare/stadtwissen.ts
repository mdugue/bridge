/**
 * What the twin knows, readable without the scene (scripts/bake-stadtwissen.ts,
 * lib/city/stadtwissen.ts, ADR 0055): each tile's directory of named,
 * addressed and listed buildings, with what counting reads (every
 * building, the trees, bridges and tram stops), cached, and the site's index — its
 * landmarks with the committed Wikidata excerpt, the sources — built
 * uncached every run. For the walks' author and an agent's tools; the
 * viewer never loads it. Its bake's entries name this module
 * (bake-entries.ts `stadtwissen`).
 */
import { existsSync } from "node:fs";
import { parseBakeFile } from "../../lib/city/bake-file";
import { MONUMENTS_FILE } from "../../lib/city/monuments-file";
import { OSM_BUILDINGS_FILE } from "../../lib/city/osm-buildings-file";
import type { SourceInfo, SourceKey } from "../../lib/city/provenance";
import {
  STADTWISSEN_FILE,
  WIKIDATA_FACTS_FILE,
} from "../../lib/city/stadtwissen";
import type {
  StadtwissenIndex,
  WikidataFile,
  WissenTile,
} from "../../lib/city/stadtwissen";
import {
  cityMeshSourceFiles,
  sideFileSource,
  siteDataDir,
  tileArtifacts,
} from "../../lib/city/tile";
import { BAKE_ENTRIES } from "../bake-entries";
import { stadtwissenIndex, stadtwissenTile } from "../bake-stadtwissen";
import { SITE, at, cacheKey, cached, publish, readJson, utf8 } from "./context";
import { landmarkFile } from "./landmarks";

type TileInput = Parameters<typeof stadtwissenTile>[0];

/** An optional source file's JSON; undefined where the tile has none. */
const optional = (path: string): unknown =>
  existsSync(path) ? readJson(path) : undefined;

/** One tile's directory, cached on the buildings, their OSM facts, the
 *  landmarks and the monuments it is read from: its published name and
 *  its content. */
async function tileFile(
  tile: string
): Promise<{ file: string; directory: WissenTile }> {
  const src = cityMeshSourceFiles(SITE, tile);
  const files = tileArtifacts(tile);
  const side = (
    kind: "bridge" | "monuments" | "tram" | "treeFacts" | "trees"
  ) => at(sideFileSource(SITE, files[kind].file));
  const monuments = side("monuments");
  // what counting and ranking read: optional, a tile without them has none
  // (their readers are cast: the lines' and the trees' sources, excused in
  // AGENTS.md until the schema pass)
  const counted = {
    trees: side("trees"),
    treeFacts: side("treeFacts"),
    bridges: side("bridge"),
    tram: side("tram"),
  };
  const inputs = [
    at(src.city),
    at(src.osmBuild),
    at(src.landmarks),
    monuments,
    ...Object.values(counted),
  ];
  const name = `stadtwissen_${tile}.json`;
  const bytes = await cached(
    name,
    cacheKey(inputs, BAKE_ENTRIES.stadtwissen),
    () =>
      utf8(
        stadtwissenTile({
          tile,
          city: readJson(at(src.city)) as TileInput["city"],
          osm: existsSync(at(src.osmBuild))
            ? parseBakeFile(
                OSM_BUILDINGS_FILE,
                readJson(at(src.osmBuild)),
                src.osmBuild
              ).objects
            : {},
          landmarks: landmarkFile(tile),
          monuments: existsSync(monuments)
            ? parseBakeFile(MONUMENTS_FILE, readJson(monuments), monuments)
            : undefined,
          trees: optional(counted.trees) as TileInput["trees"],
          treeFacts: optional(counted.treeFacts) as TileInput["treeFacts"],
          bridges: optional(counted.bridges) as TileInput["bridges"],
          tram: optional(counted.tram) as TileInput["tram"],
        })
      )
  );
  return {
    file: publish(name, bytes),
    directory: JSON.parse(Buffer.from(bytes).toString("utf-8")) as WissenTile,
  };
}

/** Publishes the baked tiles' directories and the site's index, and
 *  hands both back (the walks' places are read from them). */
export async function publishStadtwissen(
  tiles: readonly string[],
  epsg: number,
  sources: Readonly<Record<SourceKey, SourceInfo>>
): Promise<{ index: StadtwissenIndex; tiles: WissenTile[] }> {
  const wissenTiles: StadtwissenIndex["tiles"] = [];
  const directories: WissenTile[] = [];
  for (const tile of tiles) {
    const { file, directory } = await tileFile(tile);
    wissenTiles.push({ id: tile, file });
    directories.push(directory);
  }
  const wikidata = at(`${siteDataDir(SITE)}/${WIKIDATA_FACTS_FILE}`);
  const index = stadtwissenIndex({
    site: SITE.id,
    epsg,
    tiles: wissenTiles,
    sources: {
      lod2: sources.lod2,
      osm: sources.osm,
      wikidata: sources.wikidata,
    },
    // the baked tiles' only, as the tiles' own files
    landmarks: tiles.flatMap((tile) => {
      const file = landmarkFile(tile);
      return file ? [{ tile, file }] : [];
    }),
    wikidata: existsSync(wikidata)
      ? (readJson(wikidata) as WikidataFile)
      : undefined,
  });
  publish(STADTWISSEN_FILE, utf8(index));
  return { index, tiles: directories };
}
