/**
 * The OGC 3D Tiles tileset the viewer streams (3DTilesRendererJS), and the
 * `extras` the runtime dresses each glTF by: what the content is (in the
 * glTF's own extras: its kind, tile, level and extent) and the side files
 * it is dressed with (on its tile in the tileset: `TerrainFiles`,
 * `CityFiles` — a glTF's bytes do not change when a side file's name
 * does). scripts/prepare-data.ts writes both; app/_components/
 * tile-stream.ts reads them as one. No THREE, no DOM.
 *
 * Tree, per site tile:
 *
 *   tile           no content                     refine ADD   (always, once visible)
 *     ├ buildings far  content: a quarter's LoD2, simplified  refine REPLACE
 *     │   └ buildings    content: the quarter's LoD2 as baked
 *     ├ … one such pair per quarter of the tile that has buildings (≤ 4)
 *     └ terrain L1 content: 512² terrain         refine REPLACE
 *         └ terrain L0 content: TIN terrain + the tile's dressing
 *
 * A tile's buildings come in its four quarters (ADR 0068), each with a box
 * around its own buildings: the near level is asked for where the camera
 * comes near a quarter, not the whole tile. Every quarter draws with the
 * tile's feature ids and one object table for all of them
 * (`CityFiles.objects`). The buildings of a tile load whenever the tile is
 * in view, far off as the
 * same LoD2 simplified to half a metre (half of the triangles; what goes
 * is small roof detail and the per-vertex facade detail — windows along
 * the ground, doors — that nothing resolves at that distance), and near as
 * baked (`FAR_CITY_SIMPLIFY`, `FAR_CITY_ERROR`). The terrain
 * refines from the coarse level to the fine one by screen-space error, and
 * only the fine level carries vegetation, lamps, monuments, street
 * furniture, rails, walls
 * and stairs. Which tile gets the fine level is a question of distance, not
 * of a "primary" role.
 *
 * The tileset's frame is the site's recentered data frame (Z-up, like every
 * 3D Tiles frame); the glTF content is Y-up as glTF requires, and the
 * renderer rotates it in. The tileset's group sits in the viewer's rotated
 * `world` group like every other data-frame layer.
 */
import type { Landmark } from "./landmarks";
import type { TerrainBounds } from "./terrain-geometry";
import { TERRAIN_RASTER_KINDS } from "./tile";
import type {
  AskKind,
  CoarseDressingKind,
  DressingKind,
  TileArtifactKind,
} from "./tile";
import type { WaterLook } from "./water-bodies";

/**
 * Whether a tile owns the point: west and south edges in, east and north
 * edges out, so a point on a seam belongs to exactly one tile. Features a bake
 * reads with a margin (lamps near the edge) are dressed by their owner only.
 */
export function ownsPoint(
  bounds: TerrainBounds,
  x: number,
  y: number
): boolean {
  const [minX, minY, maxX, maxY] = bounds;
  return x >= minX && x < maxX && y >= minY && y < maxY;
}

/** Logical names; published under content-hashed names via the manifest. */
export const TILESET_FILE = "tileset.json";
/** The spawn tile alone — the `lite` scene profile (headless tests). */
export const TILESET_SPAWN_FILE = "tileset-spawn.json";

export interface TerrainLevel {
  /** heightfield grid edge */
  n: number;
  /** land-cover raster edge the level samples on desktops (phones: ≤ 2048) */
  raster: number;
}

/** Fine (0) and coarse (1) terrain. The fine level is a TIN over the native
 *  DGM (`TerrainExtras.tin`); its `n` is the grid it falls back to when the
 *  DGM has holes. */
export const TERRAIN_LEVELS: Record<0 | 1, TerrainLevel> = {
  0: { n: 1024, raster: 4096 },
  1: { n: 512, raster: 2048 },
};

/**
 * Geometric error (m) of the coarse terrain: the fine level replaces it once
 * `error · screenHeight / (distance · 2 tan(fov/2))` exceeds the renderer's
 * error target (16 px). 40 m switches at ≈2.6 km from the tile on a 1080p
 * screen at the 55° default field of view (≈2.1 km on a portrait iPhone,
 * whose camera streams at CSS pixels). Start value — tune on a GPU.
 */
export const COARSE_TERRAIN_ERROR = 40;
/** Large enough that a visible tile always refines to its terrain. */
export const TILE_ERROR = 100_000;

/**
 * The far buildings: how far (m) the simplifier may move the surface
 * (`FAR_CITY_SIMPLIFY`: half a metre, two pixels at the switch and fewer
 * beyond — a sixth of the triangles, half the bytes; 5 cm kept 62 %, 20 cm
 * 32 %, 1 m 14 % on Dresden's spawn tile), and the geometric error the
 * level counts as (`FAR_CITY_ERROR`): beside that, it lacks the facade's
 * per-vertex detail, the windows' rows along a sloping street and the
 * doors. 4 m switches to the baked LoD2 within ≈ 260 m of a tile on a
 * 1080p screen (≈ 200 m on a portrait iPhone) — the tile the camera
 * stands in always, its neighbours as it comes near them, none from the
 * air.
 */
export const FAR_CITY_SIMPLIFY = 0.5;
export const FAR_CITY_ERROR = 4;

/** The features a fine terrain tile is dressed with (published names; only
 *  the files the tile has). Which kinds these are is the artifact table's
 *  `dressing` column (lib/city/tile.ts). */
export type DressingFiles = Partial<Record<DressingKind, string>>;

/**
 * The terrain extras' raster keys in the order they are written (on the
 * level's tile in the tileset). Which file each names, on which level and
 * beside what, is the artifact table's `terrain` column (lib/city/tile.ts).
 */
export const TERRAIN_RASTER_KEYS = [
  "landcover",
  "landcoverLow",
  "ndvi",
  "surface",
  "surfaceFar",
  "edges",
  "edgesFar",
  "sport",
  "sportFar",
  "sportTable",
  "cultivated",
  "cultivatedCrop",
  "cultivatedLow",
  "markings",
  "markingsTable",
  "markingsLow",
  "svf",
  "horizon",
] as const satisfies readonly (keyof TerrainExtras)[];

/** An extras key that names a raster (or its table) file. */
export type TerrainRasterKey = Exclude<
  (typeof TERRAIN_RASTER_KEYS)[number],
  "cultivatedCrop"
>;

/** The keys every level writes, an empty name where the file is missing. */
const ALWAYS_WRITTEN: ReadonlySet<string> = new Set([
  "landcover",
  "landcoverLow",
]);

/**
 * The raster part of a terrain level's extras from the published names
 * (artifact kind → name) and the colony crop: each key the table's
 * `terrain` column names for `level`, written where its file is published
 * and every file it goes beside is too (the colony raster only with its
 * crop, which follows it). The class rasters' keys are always written.
 */
export function terrainRasterExtras(
  names: Partial<Record<TileArtifactKind, string>>,
  level: 0 | 1,
  crop: TerrainExtras["cultivatedCrop"] | undefined
): Pick<TerrainFiles, "landcover" | "landcoverLow"> &
  Partial<Pick<TerrainFiles, (typeof TERRAIN_RASTER_KEYS)[number]>> {
  const has = (kind: TileArtifactKind) =>
    Boolean(names[kind]) && (kind !== "cultivatedRaster" || crop !== undefined);
  const out: Record<string, unknown> = {};
  for (const key of TERRAIN_RASTER_KEYS) {
    if (key === "cultivatedCrop") {
      if (out.cultivated !== undefined) {
        out.cultivatedCrop = crop;
      }
      continue;
    }
    const row = TERRAIN_RASTER_KINDS.find((r) =>
      r.levels[level]?.includes(key)
    );
    const written =
      row !== undefined &&
      has(row.kind) &&
      (row.with ?? []).every((kind) => has(kind as TileArtifactKind));
    if (written) {
      out[key] = names[row.kind];
    } else if (ALWAYS_WRITTEN.has(key)) {
      out[key] = "";
    }
  }
  return out as Pick<TerrainExtras, "landcover" | "landcoverLow">;
}

/** What a terrain level's glTF says of itself (its own `extras`). */
export interface TerrainContent {
  bounds: TerrainBounds;
  kind: "terrain";
  level: 0 | 1;
  /** lowest valid elevation (m) — the valley floor */
  minElevation: number;
  /** grid edge; unless `tin` is set, the first n·n vertices are the grid,
   *  row 0 = north */
  n: number;
  /**
   * Set when the mesh is an error-bounded TIN (the fine level, baked from
   * the native DGM — scripts/bake-terrain-tin.ts): `triangles` surface
   * triangles refined to `maxError` (m), in cache order with the vertical
   * skirt mixed in. The runtime indexes them for ground height
   * (lib/city/terrain-tin.ts TinIndex) instead of reading a grid.
   */
  tin?: { maxError: number; triangles: number };
  /** the site tile (not `tile`: the renderer writes its own `userData.tile`) */
  tileId: string;
  /** the water sheet's tint grid and foam lines (lib/city/water-bodies.ts;
   *  foam on the fine level only) — absent where the tile's water keeps the
   *  sheet's own colour and nothing falls */
  water?: WaterLook;
}

/** The side files a terrain level is dressed with, by their published
 *  names (on the level's tile in the tileset, `tileNode`). */
export interface TerrainFiles {
  /** fine level only */
  dressing?: DressingFiles;
  /** fine level only: its tile's coarse level's dressing file
   *  (`coarse.dressingCoarse`), which holds the third of the tile's trees
   *  that level draws — the fine level draws every tree and reads it
   *  beside its own (lib/city/tree-table.ts) */
  coarseDressing?: string;
  /** coarse level only: the few side files it is dressed with
   *  (lib/city/tile.ts `COARSE_DRESSING_KINDS`) */
  coarse?: Partial<Record<CoarseDressingKind, string>>;
  /** class raster at the level's edge */
  landcover: string;
  /** class raster at ≤ 2048² (phones) */
  landcoverLow: string;
  ndvi?: string;
  /** OSM paving raster (fine level only: its patterns are close-range) */
  surface?: string;
  /** its 1024² twin, read while the level is far from the camera (as
   *  `edgesFar`, `sportFar`; lib/city/ground-reach.ts) */
  surfaceFar?: string;
  /** edge-distance raster (fine level only) */
  edges?: string;
  edgesFar?: string;
  /** sports-ground index raster and its table of grounds (both levels;
   *  a phone's coarse level skips it, terrain-layer.ts readsSportGrounds) */
  sport?: string;
  sportFar?: string;
  sportTable?: string;
  /** allotment-colony raster cropped to the colonies, its half-resolution
   *  twin for phones, and where the crop lies: `[x, y, width, height,
   *  size]` in texels of the full `size`² raster (fine level only) */
  cultivated?: string;
  cultivatedLow?: string;
  cultivatedCrop?: [number, number, number, number, number];
  /** road-marking raster, its 1024² twin for phones, and the table they
   *  share (fine level only) */
  markings?: string;
  markingsLow?: string;
  markingsTable?: string;
  /** sky-view factor raster (both levels; the clay reads it too) */
  svf?: string;
  /** horizon raster, eight RGBA layers stacked: the far band, then the
   *  near band (both levels) */
  horizon?: string;
}

/** A terrain level as the viewer dresses it: its glTF's extras with its
 *  tile's (`contentExtras`). */
export type TerrainExtras = TerrainContent & TerrainFiles;

/** What the buildings' glTF says of itself (its own `extras`). */
export interface CityContent {
  kind: "city";
  tileId: string;
}

/** The side files the buildings are dressed with, by their published
 *  names (on both of their tiles in the tileset). */
export interface CityFiles {
  /** the tile's object table, shared by every building content of it
   *  (lib/city/object-table-glb.ts); absent in a tileset baked before the
   *  quarters, whose glTF carry their table themselves */
  objects?: string;
  /** what street photos say about the tile's facades
   *  (lib/city/facade-reading.ts) */
  facades?: string;
  /** the tile's sky-view raster, shared with its terrain (the facades'
   *  ambient light) */
  svf?: string;
}

export type CityExtras = CityContent & CityFiles;

export type ContentExtras = CityExtras | TerrainExtras;

/** A tile's side files only the inquiry card fetches (ADR 0042): the
 *  artifact table's `ask` column (lib/city/tile.ts). */
export type TileAskFiles = Partial<Record<AskKind, string>>;

export interface TilesetTileInfo {
  /** the inquiry card's files, fetched when something is asked */
  ask?: TileAskFiles;
  bounds: TerrainBounds;
  /**
   * minimap footprints per object, packed (lib/city/footprint-pack.ts).
   * Here rather than in the city content, so the minimap shows every
   * building from the start, whatever has streamed in.
   */
  footprints: string;
  id: string;
  /** the tile's bridge decks (the artifact `bridge`): the minimap draws
   *  them over the class raster, which shows the river under a bridge */
  bridges?: string;
}

/** What the viewer needs before any content has loaded. */
export interface TilesetExtras {
  epsg: number;
  /** the site's ground: its 2nd and 90th height percentile (m) and, where
   *  the bake read the land around it, the valley's depth (m) — for the
   *  valley haze (lib/city/valley-fog.ts `groundRelief`) */
  ground?: [number, number] | [number, number, number];
  /** the site's most notable landmarks, for the HUD (lib/city/landmarks.ts) */
  landmarks?: Landmark[];
  /** recenter offset: data-frame x = epsgX − cx, y = epsgY − cy */
  offset: { cx: number; cy: number };
  /** the provenance manifest (lib/city/provenance.ts), relative to the
   *  tileset; absent in a tileset baked before it */
  provenance?: string;
  site: string;
  /** the site's tiles, the spawn tile first */
  tiles: TilesetTileInfo[];
  /** the trams' timetable (lib/city/tram-timetable.ts), site-wide; absent
   *  where the site has none */
  trams?: string;
}

/** One quarter of a tile's buildings (scripts/city-quarters.ts). */
export interface BakedCityQuarter {
  /** its vertices' extent in the recentered data frame: [minX, minY, minZ,
   *  maxX, maxY, maxZ] */
  extent: readonly [number, number, number, number, number, number];
  /** the same buildings simplified (`FAR_CITY_SIMPLIFY`) */
  far: string;
  /** the buildings as baked */
  file: string;
  /** 0 south-west, 1 south-east, 2 north-west, 3 north-east */
  index: number;
}

/** Everything the bake knows about one tile when it writes the tree. */
export interface BakedTile {
  bounds: TerrainBounds;
  /** its buildings by quarter; none where the tile has none */
  city: readonly BakedCityQuarter[];
  /** the side files each content is dressed with */
  files: { city: CityFiles; terrain: Record<0 | 1, TerrainFiles> };
  id: string;
  /** terrain glb per level */
  terrain: Record<0 | 1, string>;
  /** [min, max] elevation of everything on the tile (terrain + roofs) */
  zRange: [number, number];
}

type Box = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/** A 3D Tiles bounding box around a tile's extent, in the recentered frame. */
export function tileBox(
  bounds: TerrainBounds,
  zRange: [number, number],
  offset: { cx: number; cy: number }
): Box {
  const [minX, minY, maxX, maxY] = bounds;
  const hx = (maxX - minX) / 2;
  const hy = (maxY - minY) / 2;
  const hz = Math.max((zRange[1] - zRange[0]) / 2, 1);
  return [
    minX + hx - offset.cx,
    minY + hy - offset.cy,
    (zRange[0] + zRange[1]) / 2,
    hx,
    0,
    0,
    0,
    hy,
    0,
    0,
    0,
    hz,
  ];
}

/** Half of a box's side from `a` to `b`, at least a metre. */
const half = (a: number, b: number) => Math.max((b - a) / 2, 1);

/** A 3D Tiles box around an extent of the recentered frame ([minX, minY,
 *  minZ, maxX, maxY, maxZ]), at least a metre in each half-axis. */
export function extentBox(extent: BakedCityQuarter["extent"]): Box {
  const [minX, minY, minZ, maxX, maxY, maxZ] = extent;
  return [
    (minX + maxX) / 2,
    (minY + maxY) / 2,
    (minZ + maxZ) / 2,
    half(minX, maxX),
    0,
    0,
    0,
    half(minY, maxY),
    0,
    0,
    0,
    half(minZ, maxZ),
  ];
}

/** A quarter's buildings: far as the parent, near as its one child, both
 *  in a box around the quarter's own buildings. */
function quarterNode(quarter: BakedCityQuarter, files: CityFiles) {
  const boundingVolume = { box: extentBox(quarter.extent) };
  return {
    boundingVolume,
    geometricError: FAR_CITY_ERROR,
    refine: "REPLACE",
    content: { uri: quarter.far },
    extras: files,
    children: [
      {
        boundingVolume,
        geometricError: 0,
        content: { uri: quarter.file },
        extras: files,
      },
    ],
  };
}

function tileNode(tile: BakedTile, offset: { cx: number; cy: number }) {
  const boundingVolume = { box: tileBox(tile.bounds, tile.zRange, offset) };
  return {
    boundingVolume,
    geometricError: TILE_ERROR,
    refine: "ADD",
    children: [
      ...tile.city.map((q) => quarterNode(q, tile.files.city)),
      {
        boundingVolume,
        geometricError: COARSE_TERRAIN_ERROR,
        refine: "REPLACE",
        content: { uri: tile.terrain[1] },
        extras: tile.files.terrain[1],
        children: [
          {
            boundingVolume,
            geometricError: 0,
            content: { uri: tile.terrain[0] },
            extras: tile.files.terrain[0],
          },
        ],
      },
    ],
  };
}

/**
 * A content's extras as the viewer reads them: what its glTF says of
 * itself (`own`: the scene's `userData`) with the side files its tile in
 * the tileset names (`tile.extras`, written by `tileNode`). Written into
 * `own`, which every later reader of the scene's `userData` then finds
 * whole.
 */
export function contentExtras(own: object, tile: unknown): ContentExtras {
  const files = (tile as { extras?: unknown } | null)?.extras;
  return Object.assign(
    own,
    typeof files === "object" && files !== null ? files : {}
  ) as ContentExtras;
}

/** The tileset JSON over `tiles` (the spawn tile first). */
export function buildTileset(
  tiles: BakedTile[],
  extras: TilesetExtras
): object {
  const zRange: [number, number] = [
    Math.min(...tiles.map((t) => t.zRange[0])),
    Math.max(...tiles.map((t) => t.zRange[1])),
  ];
  const bounds: TerrainBounds = [
    Math.min(...tiles.map((t) => t.bounds[0])),
    Math.min(...tiles.map((t) => t.bounds[1])),
    Math.max(...tiles.map((t) => t.bounds[2])),
    Math.max(...tiles.map((t) => t.bounds[3])),
  ];
  return {
    asset: { version: "1.1" },
    geometricError: TILE_ERROR,
    extras,
    root: {
      boundingVolume: { box: tileBox(bounds, zRange, extras.offset) },
      geometricError: TILE_ERROR,
      refine: "ADD",
      children: tiles.map((t) => tileNode(t, extras.offset)),
    },
  };
}

/**
 * The top of each tile's box (m: the highest roof or ground on it), in the
 * order of the extras' tiles — buildTileset writes the root's children in
 * that order; undefined for a child without a box. A boot that starts off
 * the spawn lifts its camera above it (boot-start.ts).
 */
export function tileTopsOf(json: unknown): (number | undefined)[] {
  const children = (
    json as {
      root?: { children?: { boundingVolume?: { box?: unknown } }[] };
    } | null
  )?.root?.children;
  if (!Array.isArray(children)) {
    return [];
  }
  return children.map(({ boundingVolume }) => {
    const box = boundingVolume?.box;
    return Array.isArray(box) &&
      typeof box[2] === "number" &&
      typeof box[11] === "number"
      ? box[2] + Math.abs(box[11])
      : undefined;
  });
}

/** Validates the parts of the tileset extras the viewer depends on. */
export function parseTilesetExtras(json: unknown): TilesetExtras {
  const extras = (json as { extras?: Partial<TilesetExtras> } | null)?.extras;
  const ok =
    typeof extras?.epsg === "number" &&
    typeof extras.offset?.cx === "number" &&
    typeof extras.offset.cy === "number" &&
    Array.isArray(extras.tiles) &&
    extras.tiles.length > 0;
  if (!ok) {
    throw new Error("tileset: extras must carry epsg, offset and tiles");
  }
  return extras as TilesetExtras;
}
