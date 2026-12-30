/**
 * The per-tile files the viewer loads next to a tile's glTF content (the
 * rasters and feature collections the terrain is dressed with), and where
 * their committed sources live. The tile list is the site's
 * (lib/city/site.ts); the glTF content and the tileset that references all
 * of it are baked by scripts/prepare-data.ts (lib/city/tileset.ts). No
 * THREE, no DOM.
 */
import { tileIdOf } from "./site";
import type { TerrainRasterKey } from "./tileset";
import type { Site } from "./site";

/**
 * A site's committed (or fetched) data: `data/<site>/` with `dgm/`,
 * `cityjson/` (the build's sources), `dlm/`, `dop/` (the bakes' outputs)
 * and `provenance.json`. Paths are relative to the repo root.
 */
export function siteDataDir(site: Site): string {
  return `data/${site.id}`;
}

/**
 * The provider's raw downloads, `data/_raw/<provider>/`, shared by all of
 * its sites (gitignored, never committed): `dom1/`, `dop/` per tile, `dlm/`,
 * `osm/`, and the download cache `downloads/`.
 */
export function providerRawDir(site: Site): string {
  return `data/_raw/${site.provider.id}`;
}

/** The edge phones get for EVERY tile, and the coarse terrain everywhere:
 *  the colour splat painted from a 4096² class raster is 85 MB of GPU memory
 *  with its mip chain, four times what a phone should spend on the ground
 *  colour of one tile. */
export const MOBILE_RASTER_PX = 2048;

/**
 * The coarse terrain's edge, on every tier: shown from ≈ 0.6 km on a phone
 * and ≈ 0.8 km on a desktop (ground-switch.ts), its 2 m texels are two to
 * three pixels at the switch and one from ≈ 2 km on. At 2048² its class raster
 * and painted splat held 25 MiB per tile, and most tiles in view are
 * coarse-only.
 */
export const COARSE_RASTER_PX = 1024;

/** The site's tile ids, the spawn tile first. */
export function tileIds(site: Site): string[] {
  return site.tiles.map((cell) => tileIdOf(site, cell));
}

/** The site's CityJSON (data/<site>/cityjson/): a build input, never served. */
export function cityJsonFile(tile: string): string {
  return `lod2_${tile}.city.json`;
}

/** The inputs of the building bake (CityJSON + DOP roof LUT + the OSM
 *  facts per object + the laser scan's small structures + the structures
 *  the surface model shows beyond LoD2 + the landmarks Wikidata knows +
 *  the roofs rebuilt from DOM1 + OSM's entrances on the walls + the
 *  dormers DOM1 shows on the pitched roofs + the shopfronts street photos
 *  show on the ground floors, with the canopies DOM1 shows over them +
 *  the facade traits they measure on the upper walls, the windows + OSM's
 *  passages through the buildings). */
export function cityMeshSourceFiles(
  site: Site,
  tile: string
): {
  city: string;
  doors: string;
  dormers: string;
  measuredRoofs: string;
  osmBuild: string;
  passages: string;
  plinths: string;
  roofColor: string;
  landmarks: string;
  shopfronts: string;
  smallBuild: string;
  structures: string;
  windows: string;
} {
  const dir = siteDataDir(site);
  return {
    city: `${dir}/cityjson/${cityJsonFile(tile)}`,
    doors: `${dir}/dlm/doors_${tile}.geojson`,
    dormers: `${dir}/dlm/dormers_${tile}.geojson`,
    osmBuild: `${dir}/dlm/osmbuild_${tile}.json`,
    passages: `${dir}/dlm/passages_${tile}.geojson`,
    plinths: `${dir}/dlm/plinths_${tile}.geojson`,
    measuredRoofs: `${dir}/dlm/roofs_${tile}.geojson`,
    roofColor: `${dir}/dop/roofcolor_${tile}.json`,
    shopfronts: `${dir}/dlm/shopfronts_${tile}.json`,
    smallBuild: `${dir}/dlm/smallbuild_${tile}.geojson`,
    structures: `${dir}/dlm/structures_${tile}.geojson`,
    landmarks: `${dir}/dlm/landmarks_${tile}.json`,
    windows: `${dir}/dlm/windows_${tile}.json`,
  };
}

export interface TileArtifact {
  /** for a downsampled raster: the committed full-size file it is baked
   *  from (under data/<site>/dlm/) and its edge (px) */
  bakedFrom?: { channels?: 2 | 4; file: string; raster: number };
  /** made by prepare-data.ts from other side files: nothing committed */
  built?: true;
  /** read by the build for a `built` row, never published */
  source?: true;
  /** file name under public/data (before content hashing) */
  file: string;
  /** false = the loader treats a missing file as "feature off" */
  required: boolean;
  /** how its published PNG is packed (scripts/pack-raster.ts): the
   *  channels it interleaves, and the steps its values are rounded to,
   *  counted from the end that must stay exact (no skyline, the open sky);
   *  a raster of one exact channel says nothing */
  pack?: {
    channels?: 2 | 4;
    /** at half its texels a side: of 2 × 2 the mean, or that of the open
     *  ground among them (a sky view) */
    halve?: "mean" | "open";
    round?: { from: 0 | 255; step: number };
  };
  /** named in the terrain extras (`terrainRasterExtras`, tileset.ts) */
  terrain?: TerrainNaming;
}

/** Where a raster (or its table) is named in the terrain extras: per
 *  level, the extras keys that carry its file, and the kinds it is written
 *  only beside (a table and its raster, a twin and its full file). */
export interface TerrainNaming {
  levels: Partial<Record<0 | 1, readonly TerrainRasterKey[]>>;
  with?: readonly string[];
}

/** The edge of the rasters a fine level reads while it is far from the
 *  camera (lib/city/ground-reach.ts): the paving, the edge
 *  distances and the sports grounds at a quarter of their texels. */
export const FAR_RASTER_PX = 1024;

/**
 * One row per side file. Besides its name, a row says where the viewer
 * finds it — `dressing`: named in the fine terrain's dressing extras
 * (tile-stream.ts fetches it per tile); `coarse`: named in the coarse
 * terrain's, for what must show beyond the fine level's reach; `ask`:
 * named in the tileset's tile list for the inquiry card (ADR 0042),
 * fetched only when something is asked — and `osm`: the file is derived
 * from OpenStreetMap, so its JSON carries the ODbL credit (checked over
 * every committed file by features.test.ts) — and `terrain`: the extras
 * keys a terrain level names the raster under (tileset.ts
 * `terrainRasterExtras`, in the extras' own key order).
 */
interface ArtifactSpec {
  ask?: true;
  bakedFrom?: {
    /** the raster's interleaved channels (a PNG that many times as wide) */
    channels?: 2 | 4;
    file: (tile: string) => string;
    raster: number;
  };
  built?: true;
  /** named in the coarse terrain's extras: what that level is dressed with */
  coarse?: true;
  dressing?: true;
  file: (tile: string) => string;
  osm?: true;
  pack?: TileArtifact["pack"];
  required?: true;
  /** a committed file the build reads and does not publish: a source of
   *  a `built` row */
  source?: true;
  terrain?: TerrainNaming;
}

const named =
  (stem: string, ext: string) =>
  (tile: string): string =>
    `${stem}_${tile}.${ext}`;

const ARTIFACTS = {
  landcover: {
    file: named("landcover", "png"),
    required: true,
    terrain: { levels: { 0: ["landcover"] } },
  },
  // The edge phones get (MOBILE_RASTER_PX), downsampled (NEAREST) by
  // prepare-data from the committed 4096² raster.
  landcoverLow: {
    file: (tile) => `landcover_${tile}.r${MOBILE_RASTER_PX}.png`,
    required: true,
    bakedFrom: { file: named("landcover", "png"), raster: MOBILE_RASTER_PX },
    terrain: { levels: { 0: ["landcoverLow"] } },
  },
  // The coarse level's (COARSE_RASTER_PX), on every tier.
  landcoverCoarse: {
    file: (tile) => `landcover_${tile}.r${COARSE_RASTER_PX}.png`,
    required: true,
    bakedFrom: { file: named("landcover", "png"), raster: COARSE_RASTER_PX },
    terrain: { levels: { 1: ["landcover", "landcoverLow"] } },
  },
  vegrows: {
    file: named("vegrows", "geojson"),
    required: true,
    dressing: true,
  },
  // Optional: the canopy bake skips a tile without DOM1 (rows still plant).
  // A source of the tile's tree table (`dressing`), never served.
  canopy: { file: named("canopy", "geojson"), source: true },
  ndvi: {
    file: named("ndvi", "png"),
    pack: { halve: "mean", round: { from: 0, step: 4 } },
    terrain: { levels: { 0: ["ndvi"], 1: ["ndvi"] } },
  },
  // Optional: the OSM paving raster (pipeline/bake/surface.py); without
  // it the ground draws the land-cover class's default pattern.
  surface: {
    file: named("surface", "png"),
    pack: { channels: 4 },
    terrain: { levels: { 0: ["surface"] } },
  },
  // The same at FAR_RASTER_PX for a fine level far from the camera, where
  // the patterns have faded and only the paving's kind still shows:
  // 4 MiB on the GPU instead of 16. Downsampled (NEAREST) by prepare-data.
  surfaceFar: {
    file: (tile) => `surface_${tile}.r${FAR_RASTER_PX}.png`,
    bakedFrom: {
      channels: 4,
      file: named("surface", "png"),
      raster: FAR_RASTER_PX,
    },
    terrain: { levels: { 0: ["surfaceFar"] }, with: ["surface"] },
  },
  // Optional: the smoothed road/meadow edge distances
  // (pipeline/bake/edges.py); without them the shader reads the class
  // texels (kerb band only, no parking lanes).
  edges: {
    file: named("edges", "png"),
    pack: { channels: 2 },
    terrain: { levels: { 0: ["edges"] } },
  },
  // Its twin for a fine level far from the camera (2 MiB instead of 8).
  edgesFar: {
    file: (tile) => `edges_${tile}.r${FAR_RASTER_PX}.png`,
    bakedFrom: {
      channels: 2,
      file: named("edges", "png"),
      raster: FAR_RASTER_PX,
    },
    terrain: { levels: { 0: ["edgesFar"] }, with: ["edges"] },
  },
  // Optional: the OSM sports grounds (pipeline/bake/sport.py) — the index
  // raster and the table of grounds it names; without them the ground
  // under a pitch is its land-cover class.
  sport: {
    file: named("sport", "png"),
    pack: { channels: 4 },
    terrain: { levels: { 0: ["sport"], 1: ["sport"] }, with: ["sportTable"] },
  },
  // Its twin for a fine level far from the camera (4 MiB instead of 16):
  // the same rows of the same table.
  sportFar: {
    file: (tile) => `sport_${tile}.r${FAR_RASTER_PX}.png`,
    bakedFrom: {
      channels: 4,
      file: named("sport", "png"),
      raster: FAR_RASTER_PX,
    },
    terrain: { levels: { 0: ["sportFar"] }, with: ["sport", "sportTable"] },
  },
  sportTable: {
    file: named("sport", "json"),
    osm: true,
    terrain: {
      levels: { 0: ["sportTable"], 1: ["sportTable"] },
      with: ["sport"],
    },
  },
  // Optional: the sky-view factor and the far horizon
  // (pipeline/bake/skyview.py, from the committed DGM + LoD2, the drawn
  // crowns half-transparent, Copernicus GLO-30 beyond the site): the
  // ambient light the city lets through and the long shadows past the
  // shadow map. Without them the light is as before.
  svf: {
    file: named("svf", "png"),
    pack: { halve: "open", round: { from: 255, step: 2 } },
    terrain: { levels: { 0: ["svf"], 1: ["svf"] } },
  },
  horizon: {
    file: named("horizon", "png"),
    pack: { channels: 4, halve: "mean", round: { from: 0, step: 2 } },
    terrain: { levels: { 0: ["horizon"], 1: ["horizon"] } },
  },
  // Optional: what street photos say about each building's facade
  // (lib/city/facade-reading.ts; Mapillary, CC BY-SA 4.0): the clay's
  // relief, tone and shop plinth. Without it the facades are as before.
  facades: { file: named("facades", "json") },
  // Optional: the road markings (pipeline/bake/markings.py) — the index
  // raster (rows, lane bits, centre offset) and the table of crossings
  // and stop lines; without them the roads stay unpainted.
  markings: {
    file: named("markings", "png"),
    pack: { channels: 4 },
    terrain: { levels: { 0: ["markings"] }, with: ["markingsTable"] },
  },
  // The same at 1024² for phones (`lowRasters`): 4 MiB of GPU memory
  // instead of 16, the table's rows still resolved (a wider core).
  markingsLow: {
    file: named("markings_low", "png"),
    pack: { channels: 4 },
    terrain: {
      levels: { 0: ["markingsLow"] },
      with: ["markings", "markingsTable"],
    },
  },
  markingsTable: {
    file: named("markings", "json"),
    osm: true,
    terrain: { levels: { 0: ["markingsTable"] }, with: ["markings"] },
  },
  // Optional: allotment colonies, orchards and vineyards
  // (pipeline/bake/cultivated.py) — the features (orchard trees, vine
  // rows) and the colony raster the ground paints beds on.
  cultivated: {
    file: named("cultivated", "geojson"),
    dressing: true,
    osm: true,
  },
  // (named `cultivated` in the extras: the GeoJSON owns the kind's name;
  // written only with its crop, prepare-data's `colonyCrops`)
  cultivatedRaster: {
    file: named("cultivated", "png"),
    terrain: { levels: { 0: ["cultivated"] } },
  },
  // Its half-resolution twin for phones, cropped with it by prepare-data
  // (`publishColonies`): no committed source.
  cultivatedLow: {
    file: (tile) => `cultivated_${tile}.r1024.png`,
    built: true,
    terrain: { levels: { 0: ["cultivatedLow"] }, with: ["cultivatedRaster"] },
  },
  lamps: { file: named("lamps", "geojson"), dressing: true, osm: true },
  // Basis-DLM monuments, plus the OSM fountain basins where the tile has
  // them: the bake credits OSM only then, so the row is not `osm`.
  monuments: { file: named("monuments", "geojson"), dressing: true },
  furniture: { file: named("furniture", "geojson"), dressing: true, osm: true },
  // Optional: the lamps and bins OSM lacks, from Mapillary's detected
  // objects (pipeline/bake/mapillary.py, CC BY-SA — its own file, never
  // merged into OSM's); stood with the lamps and the furniture.
  mly: { file: named("mly", "geojson"), dressing: true },
  rail: { file: named("rail", "geojson"), dressing: true },
  bridge: {
    file: named("bridge", "geojson"),
    dressing: true,
    coarse: true,
    osm: true,
  },
  railarea: { file: named("railarea", "geojson"), dressing: true },
  platform: { file: named("platform", "geojson"), dressing: true, osm: true },
  // Optional: the OSM trams — tracks, catenary supports, stop signs
  // (pipeline/bake/tram.py); without it the tile has no trams.
  tram: { file: named("tram", "geojson"), dressing: true, osm: true },
  // Optional: the OSM landing stages, groynes and ferry lines
  // (pipeline/bake/riverside.py); a tile without the river has none.
  riverside: { file: named("riverside", "geojson"), dressing: true, osm: true },
  // Optional: the street-tree cadastre (pipeline/bake/trees.py), the OSM
  // hedges and the laser-scan crowns outside the canopy mask
  // (pipeline/bake/lowveg.py; only tiles with a laser scan have them).
  // A source of the tree table and of the tree facts, never served.
  trees: { file: named("trees", "geojson"), source: true },
  // What the card says about those trees (species, location, age, the
  // measured sizes) — fetched with the first question about a tree on the
  // tile (ADR 0042), never to draw.
  treeFacts: { file: named("treefacts", "json"), ask: true },
  // Optional: the city's counted motor traffic per road section
  // (pipeline/bake/traffic.py); drawn only while its data layer is on.
  traffic: {
    file: named("traffic", "geojson"),
    dressing: true,
    coarse: true,
  },
  lowveg: { file: named("lowveg", "geojson"), dressing: true, osm: true },
  canopyx: { file: named("canopyx", "geojson"), source: true },
  // A terrain level's trees, placed by the build (scripts/bake-trees.ts,
  // lib/city/tree-table.ts), no committed source: the fine level's file,
  // and the coarse level's — which holds the third of the tile's trees
  // that level draws (lib/city/coarse-crowns.ts), and which the fine level
  // reads beside its own (`TerrainFiles.coarseDressing`).
  dressing: {
    file: (tile) => `dressing_${tile}.drs.gz`,
    built: true,
    dressing: true,
  },
  dressingCoarse: {
    file: (tile) => `dressing_${tile}.c.drs.gz`,
    built: true,
    coarse: true,
  },
} as const satisfies Record<string, ArtifactSpec>;

type Specs = typeof ARTIFACTS;
export type TileArtifactKind = keyof Specs;
type Flag = "ask" | "coarse" | "dressing" | "osm";
type KindsWith<F extends Flag> = {
  [K in TileArtifactKind]: Specs[K] extends Record<F, true> ? K : never;
}[TileArtifactKind];
/** The side files named in a fine terrain's dressing extras. */
export type DressingKind = KindsWith<"dressing">;

const kindsWith = <F extends Flag>(flag: F) =>
  (Object.keys(ARTIFACTS) as TileArtifactKind[]).filter(
    (kind) => (ARTIFACTS[kind] as ArtifactSpec)[flag]
  ) as KindsWith<F>[];

export const DRESSING_KINDS: readonly DressingKind[] = kindsWith("dressing");
/**
 * The side files the coarse terrain level is dressed with: only what must
 * show beyond the fine level's reach — the counted traffic (a data layer
 * read from the air, which stopped at every tile the fine level had not
 * reached yet), the bridges, which it rides and which the coarse level
 * draws (the buildings leave LoD2's bridge slabs out), and its dressing
 * file: its own trees, a third of the tile's (lib/city/coarse-crowns.ts).
 */
export type CoarseDressingKind = KindsWith<"coarse">;
export const COARSE_DRESSING_KINDS: readonly CoarseDressingKind[] =
  kindsWith("coarse");
/** The side files only the inquiry card fetches. */
export type AskKind = KindsWith<"ask">;
export const ASK_KINDS: readonly AskKind[] = kindsWith("ask");
/** Side files derived from OSM (their JSON must carry the ODbL credit). */
export const OSM_KINDS: readonly TileArtifactKind[] = kindsWith("osm");

/** The rows named in the terrain extras (their `terrain` column), in the
 *  table's order. */
export const TERRAIN_RASTER_KINDS: readonly ({
  kind: TileArtifactKind;
} & TerrainNaming)[] = (Object.keys(ARTIFACTS) as TileArtifactKind[]).flatMap(
  (kind) => {
    const naming = (ARTIFACTS[kind] as ArtifactSpec).terrain;
    return naming ? [{ kind, ...naming }] : [];
  }
);

/** The files of `kinds` a tile has, by kind (absent ones left out: an absent
 *  file is a feature off, never a request that can only 404). */
export function pickFiles<K extends TileArtifactKind>(
  names: Partial<Record<TileArtifactKind, string>>,
  kinds: readonly K[]
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const kind of kinds) {
    const name = names[kind];
    if (name) {
      out[kind] = name;
    }
  }
  return out;
}

/**
 * Every side file of a tile — the ONE list scripts/prepare-data.ts publishes
 * and names in the tile's glTF extras and the tileset. Under
 * data/<site>/dlm/, except the class rasters with `bakedFrom`, which
 * prepare-data downsamples (NEAREST) from the committed 4096² one.
 */
export function tileArtifacts(
  tile: string
): Record<TileArtifactKind, TileArtifact> {
  const out = {} as Record<TileArtifactKind, TileArtifact>;
  for (const kind of Object.keys(ARTIFACTS) as TileArtifactKind[]) {
    const spec: ArtifactSpec = ARTIFACTS[kind];
    out[kind] = {
      file: spec.file(tile),
      required: spec.required === true,
      ...(spec.built ? { built: true as const } : {}),
      ...(spec.source ? { source: true as const } : {}),
      ...(spec.pack ? { pack: spec.pack } : {}),
      ...(spec.terrain ? { terrain: spec.terrain } : {}),
      ...(spec.bakedFrom
        ? {
            bakedFrom: {
              file: spec.bakedFrom.file(tile),
              raster: spec.bakedFrom.raster,
              ...(spec.bakedFrom.channels
                ? { channels: spec.bakedFrom.channels }
                : {}),
            },
          }
        : {}),
    };
  }
  return out;
}

/** Where a side file's source lives (`tileArtifacts` names the file). */
export function sideFileSource(site: Site, file: string): string {
  return `${siteDataDir(site)}/dlm/${file}`;
}

/** The OSM walls (pipeline/bake/walls.py): a terrain bake input under
 *  data/<site>/dlm/ — burned into the ground as breaklines, and stood as
 *  ribbons in the fine terrain glTF — never served. */
export function wallSourceFile(site: Site, tile: string): string {
  return `${siteDataDir(site)}/dlm/walls_${tile}.geojson`;
}

/** The kerb lines (pipeline/bake/edges.py): a terrain bake input under
 *  data/<site>/dlm/ — the fine terrain glTF stands a kerb stone on them —
 *  never served. */
export function kerbSourceFile(site: Site, tile: string): string {
  return `${siteDataDir(site)}/dlm/kerbs_${tile}.geojson`;
}

/** The stairs (pipeline/bake/stairs.py): a terrain bake input under
 *  data/<site>/dlm/ — the fine terrain glTF carries them — never served. */
export function stairSourceFile(site: Site, tile: string): string {
  return `${siteDataDir(site)}/dlm/stairs_${tile}.geojson`;
}

/** The terraces (raised OSM areas, pipeline/bake/stairs.py): a terrain
 *  bake input under data/<site>/dlm/, never served. */
export function terraceSourceFile(site: Site, tile: string): string {
  return `${siteDataDir(site)}/dlm/terraces_${tile}.geojson`;
}

/** The DGM GeoTIFF (+ its .tfw sidecar) the heightfield bake reads. */
export function dgmSourceFiles(
  site: Site,
  tile: string
): { tif: string; tfw: string } {
  const dir = `${siteDataDir(site)}/dgm/dgm1_${tile}_tiff`;
  return { tif: `${dir}/dgm1_${tile}.tif`, tfw: `${dir}/dgm1_${tile}.tfw` };
}

/**
 * `public/data/manifest.json`, written by scripts/prepare-data.ts: maps each
 * artifact's logical file name (the names above) to the content-hashed name
 * it is actually served under. Hashed names let `/data/*` be cached as
 * immutable (see next.config.ts) while a re-bake still reaches every client
 * through the manifest, which is the one file served with `no-cache`.
 */
export const MANIFEST_FILE = "manifest.json";

export interface DataManifest {
  files: Record<string, string>;
  version: 1;
}

/** Resolves a logical artifact name through the manifest (unknown → as is). */
export function manifestUrl(
  manifest: DataManifest | null,
  file: string,
  base = "/data"
): string {
  return `${base}/${manifest?.files[file] ?? file}`;
}
