/**
 * A tile's object table file (`objects_<tile>.glb`, scripts/tile-glb.ts
 * `writeTableGlb`): a glb that holds nothing but an EXT_structural_metadata
 * property table, the one every building content of the tile draws with
 * (ADR 0068). Read here without three's loader: the JSON chunk, the BIN
 * chunk, and each buffer view the table reads copied out as its own
 * ArrayBuffer (lib/city/property-table.ts reads them). No THREE, no DOM.
 */
import { propertyTableViews, readStructuralMetadata } from "./property-table";
import type {
  StructuralMetadata,
  StructuralMetadataJson,
} from "./property-table";

const GLB_MAGIC = 0x46_54_6c_67;
const JSON_CHUNK = 0x4e_4f_53_4a;
const BIN_CHUNK = 0x00_4e_49_42;

interface TableGlbJson {
  bufferViews?: { byteLength: number; byteOffset?: number }[];
  extensions?: { EXT_structural_metadata?: StructuralMetadataJson };
}

/** The object table of a table glb; throws on anything else. */
export function readTableFile(bytes: Uint8Array): StructuralMetadata {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error("object table: not a glb");
  }
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== JSON_CHUNK) {
    throw new Error("object table: first chunk is not JSON");
  }
  const json = JSON.parse(
    new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))
  ) as TableGlbJson;
  const binAt = 20 + jsonLength;
  const binLength =
    binAt + 8 <= bytes.byteLength ? view.getUint32(binAt, true) : 0;
  if (binLength > 0 && view.getUint32(binAt + 4, true) !== BIN_CHUNK) {
    throw new Error("object table: second chunk is not BIN");
  }
  const bin = bytes.subarray(binAt + 8, binAt + 8 + binLength);
  const ext = json.extensions?.EXT_structural_metadata;
  if (!ext?.propertyTables?.length) {
    throw new Error("object table: no property table");
  }
  const views = new Map<number, ArrayBuffer>();
  for (const i of propertyTableViews(ext)) {
    const at = json.bufferViews?.[i];
    if (!at) {
      throw new Error(`object table: no buffer view ${i}`);
    }
    const start = at.byteOffset ?? 0;
    // a copy of its own: the reader views it from its start
    views.set(i, bin.slice(start, start + at.byteLength).buffer);
  }
  return readStructuralMetadata(ext, (i) => views.get(i));
}
