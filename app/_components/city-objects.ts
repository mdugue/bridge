/**
 * A tile's object table as its building contents share it (ADR 0068): the
 * table read from the tile's `objects_<tile>` file (or, in a tileset baked
 * before the quarters, from the glTF itself), its columns unpacked once,
 * and the float texture the clay reads per vertex — one for every quarter
 * and both levels of the tile, so a phone holds one table where it held one
 * per level before. What a building content writes into the texture (the
 * objects asked about, the objects whose windows are niches) is the union
 * of what each of its users wants; a facade reading changes the table's
 * flags for all of them.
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
  objectBandRows,
  packObjectTexels,
  shaderFlags,
} from "@/lib/city/city-mesh";
import type { CityObjectTable } from "@/lib/city/city-mesh";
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
  count: number;
  metadata: StructuralMetadata;
  table: CityObjectTable;
  texture: DataTexture;
  /** the table's columns and the texture's data on the page (bytes) */
  tableBytes: number;
  /** a user's marks (null: it marks nothing any more); writes the union
   *  of every user's into the texture */
  setMarks: (user: object, marks: ObjectMarks | null) => void;
  /** writes the flags into the texture again (after the table's flags
   *  changed: a facade reading) */
  repack: () => void;
  /** frees the texture */
  dispose: () => void;
}

/** The flags texel of every object (band 2, w): asked on `marked`, niched
 *  on `niched`, cleared everywhere else. True when a texel changed. */
export function markObjects(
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
export function typedBytes(record: object): number {
  let bytes = 0;
  for (const value of Object.values(record)) {
    if (ArrayBuffer.isView(value)) {
      bytes += value.byteLength;
    }
  }
  return bytes;
}

/** A tile's objects over its table (`readTable`: the columns unpacked). */
export function createCityObjects(
  metadata: StructuralMetadata,
  readTable: (metadata: StructuralMetadata, count: number) => CityObjectTable
): CityObjects {
  const count = metadata.tableAccessors[0]?.count ?? 0;
  const table = readTable(metadata, count);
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
  return {
    count,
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
    repack: write,
    dispose: () => texture.dispose(),
  };
}
