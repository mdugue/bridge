/**
 * A tile's object table as its building contents share it (ADR 0068): the
 * table read from the tile's `objects_<tile>` file, its columns unpacked
 * once, and the float texture the clay reads per vertex — one for every
 * quarter and both levels of the tile, so a phone holds one table where it
 * held one per level before. What a building content writes into the
 * texture (the objects asked about, the objects whose windows are niches)
 * is the union of what each of its users wants; the tile's facade
 * readings change the table's flags once, for all of them.
 */
import {
  DataTexture,
  FloatType,
  NearestFilter,
  RGBAFormat,
} from "three/webgpu";
import {
  OBJECT_TEXEL_BANDS,
  OBJECT_TEXTURE_WIDTH,
  OBJECT_SOURCE_DORMER,
  objectBandRows,
  packObjectTexels,
  shaderFlags,
} from "@/lib/city/city-mesh";
import type { CityObjectTable } from "@/lib/city/city-mesh";
import {
  applyFacadeReadings,
  isFacadeReadings,
} from "@/lib/city/facade-reading";
import type { StructuralMetadata } from "@/lib/city/property-table";
import { textureBytes, trackTexture } from "./three-utils";

/** What one user of the table marks in its texture. */
export interface ObjectMarks {
  /** the objects someone asks about (the clay's pencil hatch) */
  marked: ReadonlySet<number>;
  /** the objects whose windows are real niches now */
  niched: ReadonlySet<number>;
}

export interface CityObjects {
  metadata: StructuralMetadata;
  table: CityObjectTable;
  texture: DataTexture;
  /** the table's columns and the texture's data on the page (bytes) */
  tableBytes: number;
  /** a user's marks (null: it marks nothing any more); writes the union
   *  of every user's into the texture */
  setMarks: (user: object, marks: ObjectMarks | null) => void;
  /** the objects of a building (its id in the table), found once per tile */
  objectsOf: (buildingId: string) => readonly number[];
  /** the tile's facade readings, asked for once: the first content to
   *  find this false reads them (`facadeReadings`) */
  facadesAsked: boolean;
  /** applies the tile's facade readings to the flags and the texture
   *  (none once it is freed) */
  facadeReadings: (readings: unknown) => void;
  /** frees the texture */
  dispose: () => void;
}

/** The table one building content holds while it draws with it, and its
 *  `release` once it is done (tile-stream.ts). */
export interface HeldCityObjects {
  objects: CityObjects;
  release: () => void;
}

/** The flags texel of every object (band 2, w): asked on `marked`, niched
 *  on `niched`, cleared everywhere else. True when a texel changed. */
function markObjects(
  texture: DataTexture,
  table: CityObjectTable,
  marked: ReadonlySet<number>,
  niched: ReadonlySet<number>
): boolean {
  const data = texture.image.data as Float32Array;
  const band = OBJECT_TEXTURE_WIDTH * objectBandRows(table.count) * 4;
  let changed = false;
  for (let i = 0; i < table.count; i += 1) {
    const want = shaderFlags(table, i, marked.has(i), niched.has(i));
    const at = 2 * band + i * 4 + 3;
    if (data[at] !== want) {
      data[at] = want;
      changed = true;
    }
  }
  return changed;
}

/** The bytes of an object's typed-array members. */
function typedBytes(record: object): number {
  let bytes = 0;
  for (const value of Object.values(record)) {
    if (ArrayBuffer.isView(value)) {
      bytes += value.byteLength;
    }
  }
  return bytes;
}

/**
 * Reads the style columns of the property table into typed columns. Column
 * by column rather than row by row: a row read would decode every fact
 * string of every object, which only the inquiry card ever needs.
 */
function readObjectTable(
  metadata: StructuralMetadata,
  count: number
): CityObjectTable {
  const table: CityObjectTable = {
    count,
    baseZ: new Float32Array(count),
    building: new Uint8Array(count),
    eaveH: new Float32Array(count),
    ensemble: new Uint32Array(count),
    flags: new Uint16Array(count),
    group: new Uint32Array(count),
    glow: new Uint8Array(count),
    roof: new Float32Array(count * 3),
    root: new Uint32Array(count),
    rough: new Float32Array(count),
    source: new Uint8Array(count),
    storeyH: new Float32Array(count),
    tint: new Float32Array(count * 3),
    winAxis: new Float32Array(count),
    winH: new Float32Array(count),
    winStyle: new Uint32Array(count),
    winW: new Float32Array(count),
  };
  const accessor = metadata.tableAccessors[0];
  // absent columns stay 0 (`source` before plan 034: LoD2)
  const scalar = (
    name: string,
    out: Float32Array | Uint8Array | Uint16Array | Uint32Array
  ) => accessor?.readColumn(name, out);
  scalar("baseZ", table.baseZ);
  scalar("building", table.building);
  scalar("eaveH", table.eaveH);
  scalar("flags", table.flags);
  scalar("glow", table.glow);
  scalar("root", table.root);
  // a tile baked before the ensembles: each tree is its own
  table.ensemble.set(table.root);
  scalar("ensemble", table.ensemble);
  scalar("group", table.group);
  scalar("rough", table.rough);
  scalar("source", table.source);
  scalar("storeyH", table.storeyH);
  // a tile baked before the windows has none (absent columns stay 0)
  scalar("winAxis", table.winAxis);
  scalar("winH", table.winH);
  scalar("winStyle", table.winStyle);
  scalar("winW", table.winW);
  scalar("roof", table.roof);
  scalar("tint", table.tint);
  return table;
}

/** A tile's objects over its table. */
export function createCityObjects(metadata: StructuralMetadata): CityObjects {
  const ids = metadata.tableAccessors[0];
  const table = readObjectTable(metadata, ids?.count ?? 0);
  const buildingOf =
    ids && "buildingId" in ids.properties
      ? (i: number) => String(ids.getPropertyValue("buildingId", i))
      : null;
  let byBuilding: Map<string, number[]> | null = null;
  let disposed = false;
  const height = objectBandRows(table.count) * OBJECT_TEXEL_BANDS;
  const texture = new DataTexture(
    packObjectTexels(table),
    OBJECT_TEXTURE_WIDTH,
    height,
    RGBAFormat,
    FloatType
  );
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  trackTexture(texture, textureBytes(OBJECT_TEXTURE_WIDTH, height, 16, false));
  const users = new Map<object, ObjectMarks>();
  const write = () => {
    const marked = new Set<number>();
    const niched = new Set<number>();
    for (const marks of users.values()) {
      for (const i of marks.marked) {
        marked.add(i);
      }
      for (const i of marks.niched) {
        niched.add(i);
      }
    }
    if (markObjects(texture, table, marked, niched)) {
      texture.needsUpdate = true;
    }
  };
  const objects: CityObjects = {
    metadata,
    table,
    texture,
    tableBytes:
      typedBytes(table) + (texture.image.data as Float32Array).byteLength,
    setMarks: (user, marks) => {
      if (marks) {
        users.set(user, marks);
      } else if (!users.delete(user)) {
        return;
      }
      write();
    },
    objectsOf: (buildingId) => {
      if (!byBuilding) {
        byBuilding = new Map();
        const count = buildingOf ? table.count : 0;
        for (let i = 0; i < count; i += 1) {
          const id = buildingOf?.(i) ?? "";
          const list = byBuilding.get(id);
          if (list) {
            list.push(i);
          } else {
            byBuilding.set(id, [i]);
          }
        }
      }
      return byBuilding.get(buildingId) ?? [];
    },
    facadesAsked: false,
    facadeReadings: (readings) => {
      if (
        !disposed &&
        buildingOf &&
        isFacadeReadings(readings) &&
        applyFacadeReadings(
          table.flags,
          buildingOf,
          readings,
          (i) => table.source[i] === OBJECT_SOURCE_DORMER
        )
      ) {
        write();
      }
    },
    dispose: () => {
      disposed = true;
      texture.dispose();
    },
  };
  return objects;
}
