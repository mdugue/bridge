/**
 * A tile's object table file (`objects_<tile>.glb`, scripts/tile-glb.ts
 * `writeTableGlb`): a glb that holds nothing but an EXT_structural_metadata
 * property table, the one every building content of the tile draws with
 * (ADR 0068). Read here without three's loader: the container split by
 * glb-container.ts, and each buffer view the table reads copied out as its own
 * ArrayBuffer (lib/city/property-table.ts reads them). No THREE, no DOM.
 */
import { readGlb } from "./glb-container";
import { propertyTableViews, readStructuralMetadata } from "./property-table";
import type {
  StructuralMetadata,
  StructuralMetadataJson,
} from "./property-table";

interface TableGlbJson {
  bufferViews?: { byteLength: number; byteOffset?: number }[];
  extensions?: { EXT_structural_metadata?: StructuralMetadataJson };
}

/** The object table of a table glb; throws on anything else. */
export function readTableFile(bytes: Uint8Array): StructuralMetadata {
  const { json, bin } = readGlb<TableGlbJson>(bytes);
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
