/**
 * Writes the glTF binaries the viewer streams (lib/city/tileset.ts): one
 * terrain mesh per tile and level, one building mesh per tile. Standard glTF
 * 2.0 with KHR_meshopt_compression (khr-meshopt.ts: gltf-transform writes
 * EXT, the last step renames it and packs the attributes in meshopt's v1
 * codec), so any glTF tool that reads KHR can open them, and the
 * buildings carry their per-object style table the standard way —
 * EXT_mesh_features (a feature id per vertex) pointing into an
 * EXT_structural_metadata property table.
 *
 * Input geometry is in the site's recentered data frame (Z-up); it is written
 * Y-up as glTF requires ((x, y, z) → (x, z, −y)), and 3D Tiles turns it back
 * (the tileset's frame is Z-up). Positions are quantised to 16 bits and
 * normals to 8 (KHR_mesh_quantization) with the dequantisation on the node,
 * so shaders derive data-frame coordinates from world space, never from
 * `position`. Build-time only; no DOM.
 */
import { Document, getBounds, Logger, NodeIO } from "@gltf-transform/core";
import type { Primitive } from "@gltf-transform/core";
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
} from "@gltf-transform/extensions";
import {
  compactPrimitive,
  dequantize,
  quantize,
  reorder,
  simplify,
} from "@gltf-transform/functions";
import {
  MeshoptDecoder,
  MeshoptEncoder,
  MeshoptSimplifier,
} from "meshoptimizer";
import { packed, welded } from "../lib/city/weld";
import { ownBuffer, pad, readGlb, writeGlb } from "../lib/city/glb-container";
import { weldExact } from "./glb-weld";
import { toExtMeshopt, toKhrMeshopt } from "./khr-meshopt";

/**
 * A property table column: one value (SCALAR), tuple (VEC3), string
 * (STRING, "" for none) or code (ENUM: a code list's value, "" for none —
 * written as UINT16 indices into an enum of the codes the tile uses) per
 * feature. `noData` marks the value that means
 * "unknown" in a numeric column; the schema carries it as the default too,
 * so a reader resolving noData hands back the same marker instead of 0 (a
 * real value: a flat roof's pitch).
 */
export type Column =
  | {
      type: "SCALAR";
      componentType: "FLOAT32";
      values: Float32Array;
      noData?: number;
    }
  | { type: "SCALAR"; componentType: "UINT8"; values: Uint8Array }
  | { type: "SCALAR"; componentType: "UINT16"; values: Uint16Array }
  | { type: "SCALAR"; componentType: "UINT32"; values: Uint32Array }
  | { type: "VEC3"; componentType: "FLOAT32"; values: Float32Array }
  | { type: "STRING"; values: readonly string[] }
  | { type: "ENUM"; values: readonly string[] };

export interface PropertyTable {
  /** the class name in the embedded schema */
  className: string;
  count: number;
  properties: Record<string, Column>;
}

export interface MeshInput {
  /**
   * custom vertex attributes (glTF names, `_UPPER_CASE`). Float32: three's
   * WebGPU backend has no 1-component 8/16-bit vertex format, and every
   * renderer reads these as floats anyway (whole-number feature ids).
   */
  attributes?: Record<string, Float32Array<ArrayBuffer>>;
  /** further meshes, each on a node of its own next to this one (a tile's
   *  stairs beside its terrain); only their geometry is read */
  children?: MeshChild[];
  /** linear RGB per vertex (COLOR_0) */
  colors?: Float32Array<ArrayBuffer>;
  /** glTF `extras` of the scene: whatever the runtime needs next to the mesh */
  extras: Record<string, unknown>;
  indices?: Uint32Array<ArrayBuffer>;
  /** a child whose vertices and triangles already run along it (the kerbs'
   *  strips): the parent's `reorder` leaves it alone */
  keepOrder?: boolean;
  name: string;
  /** vertex normals; bake them, the runtime never recomputes */
  normals: Float32Array;
  /** the writer may turn `positions` and `normals` to glTF's frame where
   *  they lie: the caller reads neither again (a dense tile's buildings,
   *  a quarter gigabyte the copies would hold beside them) */
  owned?: boolean;
  positions: Float32Array;
  /** per-feature table; requires a `_FEATURE_ID_0` attribute */
  table?: PropertyTable;
  /** texture coordinates (TEXCOORD_0), two per vertex, within [0, 1]: they
   *  are quantised to 16 bits (a fence's pattern code and position) */
  uvs?: Float32Array<ArrayBuffer>;
  /** reorder vertices and triangles for the vertex cache and meshopt (the
   *  fine terrain's TIN: nothing reads its order; the grid keeps its own) */
  reorder?: boolean;
  /** custom vertex attributes of two or four components as normalised
   *  16-bit integers (glTF names, `_UPPER_CASE`; a reader sees −1…1):
   *  written as they are, never quantised again (a wall vertex's place
   *  along its wall, lib/city/windows.ts) */
  vectors?: Record<
    string,
    { array: Int16Array<ArrayBuffer>; type: "VEC2" | "VEC4" }
  >;
  /** merge vertices whose every attribute is equal (flat-shaded buildings);
   *  implies `reorder` */
  weld?: boolean;
}

/** A mesh beside the main one: geometry only. */
export type MeshChild = Omit<
  MeshInput,
  "children" | "extras" | "table" | "weld"
>;

/** Extensions gltf-transform cannot read: `simplifyGlb` reads a glb that
 *  carries them and puts the table back itself (`addPropertyTable`). */
const PUT_BACK = new Set(["EXT_mesh_features", "EXT_structural_metadata"]);

/** Warnings only: at INFO every transform logs a line per glTF ("prune:
 *  Removed types…"), a hundred lines of noise in each build log; nor the
 *  warning that it drops the extensions `simplifyGlb` puts back. */
class BakeLogger extends Logger {
  override warn(text: string): void {
    const missing = /^Missing optional extension, "(?<extension>.+)"\.$/u.exec(
      text
    );
    if (!missing || !PUT_BACK.has(missing.groups?.extension ?? "")) {
      super.warn(text);
    }
  }
}
const logger = new BakeLogger(Logger.Verbosity.WARN);

async function io(): Promise<NodeIO> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  return new NodeIO()
    .setLogger(logger)
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({
      "meshopt.encoder": MeshoptEncoder,
      "meshopt.decoder": MeshoptDecoder,
    });
}

/** Data frame (Z-up) → glTF (Y-up): (x, y, z) → (x, z, −y). */
function toYUp(xyz: Float32Array, inPlace = false): Float32Array<ArrayBuffer> {
  const out = inPlace
    ? (xyz as Float32Array<ArrayBuffer>)
    : new Float32Array(xyz.length);
  for (let i = 0; i < xyz.length; i += 3) {
    const y = xyz[i + 1];
    out[i] = xyz[i];
    out[i + 1] = xyz[i + 2];
    out[i + 2] = -y;
  }
  return out;
}

function addPrimitive(
  doc: Document,
  input: Omit<MeshInput, "children" | "extras">
): Primitive {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  type Values =
    | Float32Array<ArrayBuffer>
    | Uint8Array<ArrayBuffer>
    | Uint16Array<ArrayBuffer>
    | Uint32Array<ArrayBuffer>;
  const accessor = (array: Values, type: "SCALAR" | "VEC2" | "VEC3") =>
    doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute(
      "POSITION",
      accessor(toYUp(input.positions, input.owned), "VEC3")
    )
    .setAttribute(
      "NORMAL",
      accessor(toYUp(input.normals, input.owned), "VEC3")
    );
  if (input.colors) {
    prim.setAttribute("COLOR_0", accessor(input.colors, "VEC3"));
  }
  if (input.uvs) {
    prim.setAttribute("TEXCOORD_0", accessor(input.uvs, "VEC2"));
  }
  for (const [name, array] of Object.entries(input.attributes ?? {})) {
    prim.setAttribute(name, accessor(array, "SCALAR"));
  }
  for (const [name, v] of Object.entries(input.vectors ?? {})) {
    prim.setAttribute(
      name,
      doc
        .createAccessor()
        .setArray(v.array)
        .setType(v.type)
        .setNormalized(true)
        .setBuffer(buffer)
    );
  }
  if (input.indices) {
    prim.setIndices(accessor(input.indices, "SCALAR"));
  }
  return prim;
}

type ChildInput = NonNullable<MeshInput["children"]>[number];

/**
 * A child given as a triangle soup, indexed: vertices whose position,
 * normal, colour and texture coordinate are bit for bit the same become
 * one. A quad's two triangles share two corners and a ribbon's quads their
 * ends, so a tile's kerbs, stairs and walls draw the same picture from
 * about a third of the vertices. Not for a child with custom attributes.
 */
export function indexed(child: ChildInput): ChildInput {
  // (a column this does not compare would merge vertices that differ in
  // it and stay at the soup's length beside the welded ones)
  if (child.attributes || child.vectors) {
    throw new Error(
      `indexed: the child "${child.name}" carries custom attributes; give it indices`
    );
  }
  const columns: [Float32Array, number][] = [
    [child.positions, 3],
    [child.normals, 3],
  ];
  if (child.colors) {
    columns.push([child.colors, 3]);
  }
  if (child.uvs) {
    columns.push([child.uvs, 2]);
  }
  const w = welded(columns, child.positions.length / 3);
  return {
    ...child,
    positions: packed(child.positions, 3, w),
    normals: packed(child.normals, 3, w),
    ...(child.colors && { colors: packed(child.colors, 3, w) }),
    ...(child.uvs && { uvs: packed(child.uvs, 2, w) }),
    indices: w.indices,
  };
}

/** Only positions, normals, colours and texture coordinates are quantised:
 *  the custom attributes are ids and flags that must stay exact (quantize
 *  would squeeze them to 12 bits), the vectors are quantised already. */
const QUANTIZE = {
  pattern: /^(?:POSITION|NORMAL|COLOR_0|TEXCOORD_0)$/u,
  quantizePosition: 16,
  quantizeNormal: 8,
  quantizeColor: 8,
  quantizeTexcoord: 16,
};

/** The glb for one mesh (plus any `children`, each on its own node),
 *  meshopt-compressed, optionally with a feature table. */
export async function writeMeshGlb(input: MeshInput): Promise<Uint8Array> {
  const doc = new Document().setLogger(logger);
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
    });
  const mesh = doc
    .createMesh(input.name)
    .addPrimitive(addPrimitive(doc, input));
  const scene = doc
    .createScene(input.name)
    .addChild(doc.createNode(input.name).setMesh(mesh));
  const addChildren = (children: readonly MeshChild[]) => {
    for (const child of children) {
      const childMesh = doc
        .createMesh(child.name)
        .addPrimitive(
          addPrimitive(doc, child.indices ? child : indexed(child))
        );
      scene.addChild(doc.createNode(child.name).setMesh(childMesh));
    }
  };
  const children = input.children ?? [];
  addChildren(children.filter((child) => !child.keepOrder));
  scene.setExtras(input.extras);
  const transforms = [];
  if (input.weld || input.reorder) {
    // Reordered for the vertex cache — and for meshopt, which compresses a
    // cache-ordered stream far better (a TIN's gzipped glTF shrinks by about
    // a third). A grid keeps its order: the runtime reads ground height
    // from it.
    transforms.unshift(reorder({ encoder: MeshoptEncoder }));
  }
  if (input.weld) {
    transforms.unshift(weldExact());
  }
  await doc.transform(...transforms);
  // these come as they are, after the reorder, which reorders every mesh
  addChildren(children.filter((child) => child.keepOrder));
  await doc.transform(quantize(QUANTIZE));
  const writer = await io();
  const glb = await writer.writeBinary(doc);
  return toKhrMeshopt(input.table ? addPropertyTable(glb, input.table) : glb);
}

/**
 * A glb `writeMeshGlb` wrote, with every vertex its shape does not need
 * dropped (meshopt's simplifier, no attribute weighed): none moves the
 * surface more than `error` (m, of a mesh `extent` m across at most); the
 * vertices left keep their attributes as they were. It reads the written
 * glb, so the result is that file simplified and nothing else — but for
 * the objects `drop` names by their `_FEATURE_ID_0`: their triangles go
 * first. No property table goes on (a tile's buildings carry theirs in a
 * file of its own, `writeTableGlb`).
 */
export async function simplifyGlb(
  glb: Uint8Array,
  error: number,
  drop?: (id: number) => boolean
): Promise<Uint8Array> {
  const nodeIO = await io();
  await MeshoptSimplifier.ready;
  const read = await nodeIO.readBinary(toExtMeshopt(glb));
  const doc = read.setLogger(logger);
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
    });
  await doc.transform(dequantize({ pattern: QUANTIZE.pattern }), weldExact());
  if (drop) {
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        dropObjects(prim, drop);
      }
    }
  }
  // meshopt's error is a share of the mesh's own extent: the scene's
  // bounds in metres, the node's scale included
  const { min, max } = getBounds(doc.getRoot().listScenes()[0]);
  const extent = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  await doc.transform(
    simplify({
      simplifier: MeshoptSimplifier,
      ratio: 0,
      error: error / extent,
    }),
    reorder({ encoder: MeshoptEncoder }),
    quantize(QUANTIZE)
  );
  return toKhrMeshopt(await nodeIO.writeBinary(doc));
}

/**
 * A glb that holds nothing but a property table (EXT_structural_metadata,
 * as `addPropertyTable` writes it): a tile's object table, read once for
 * all of its building contents (lib/city/object-table-glb.ts).
 */
export function writeTableGlb(table: PropertyTable): Uint8Array {
  return addPropertyTable(
    writeGlb({ asset: { version: "2.0" }, buffers: [{ byteLength: 0 }] }, []),
    table
  );
}

/** `prim` without the triangles of the objects `gone` names (by their
 *  `_FEATURE_ID_0`), its vertices compacted to those left. */
function dropObjects(prim: Primitive, gone: (id: number) => boolean): void {
  const ids = prim.getAttribute("_FEATURE_ID_0");
  const index = prim.getIndices();
  const order = index?.getArray();
  if (!(ids && index && order)) {
    return;
  }
  const kept: number[] = [];
  for (let t = 0; t + 2 < order.length; t += 3) {
    if (!gone(ids.getScalar(order[t]))) {
      kept.push(order[t], order[t + 1], order[t + 2]);
    }
  }
  if (kept.length === order.length) {
    return;
  }
  index.setArray(Uint32Array.from(kept));
  compactPrimitive(prim);
}

// --- EXT_structural_metadata (gltf-transform has no writer for it) ----------

interface GltfJson {
  bufferViews?: { buffer: number; byteLength: number; byteOffset?: number }[];
  buffers?: {
    byteLength: number;
    extensions?: Record<string, unknown>;
    uri?: string;
  }[];
  extensions?: Record<string, unknown>;
  extensionsUsed?: string[];
  meshes?: { primitives: { extensions?: Record<string, unknown> }[] }[];
}

/** The enum name that stands for "no code" (the property's `noData`). */
export const ENUM_NONE = "NONE";

interface TableProperty {
  stringOffsetType?: "UINT32";
  stringOffsets?: number;
  values: number;
}

interface SchemaProperty {
  componentType?: string;
  default?: number;
  enumType?: string;
  noData?: number | string;
  type: string;
}

interface SchemaEnum {
  values: { name: string; value: number }[];
  valueType: "UINT16";
}

/** An ENUM column: the codes it uses (ENUM_NONE first, value 0) and one
 *  UINT16 index per feature. */
export function enumColumn(values: readonly string[]): {
  enumDef: SchemaEnum;
  indices: Uint16Array;
} {
  const codes = [...new Set(values.filter((v) => v !== ""))].sort();
  if (codes.length >= 0xff_ff) {
    throw new Error("enum column: more codes than UINT16 holds");
  }
  const index = new Map(codes.map((c, i) => [c, i + 1]));
  return {
    enumDef: {
      valueType: "UINT16",
      values: [
        { name: ENUM_NONE, value: 0 },
        ...codes.map((name, i) => ({ name, value: i + 1 })),
      ],
    },
    indices: Uint16Array.from(values, (v) => index.get(v) ?? 0),
  };
}

/** A STRING column as the extension stores it: the UTF-8 bytes of every
 *  value back to back, and `count + 1` byte offsets into them. */
export function stringColumn(values: readonly string[]): {
  bytes: Uint8Array;
  offsets: Uint32Array;
} {
  const encoder = new TextEncoder();
  const encoded = values.map((v) => encoder.encode(v));
  const offsets = new Uint32Array(values.length + 1);
  for (let i = 0; i < encoded.length; i += 1) {
    const e = encoded[i];
    offsets[i + 1] = offsets[i] + e.length;
  }
  const bytes = new Uint8Array(offsets[values.length]);
  for (let i = 0; i < encoded.length; i += 1) {
    const e = encoded[i];
    bytes.set(e, offsets[i]);
  }
  return { bytes, offsets };
}

/**
 * Appends a property table to a glb: its columns as buffer views at the end
 * of the BIN chunk (8-byte aligned, as the extension requires), the schema
 * and table under EXT_structural_metadata, and EXT_mesh_features on every
 * primitive, reading feature ids from `_FEATURE_ID_0`.
 */
export function addPropertyTable(
  glb: Uint8Array,
  table: PropertyTable
): Uint8Array {
  const { json, bin } = readGlb<GltfJson>(glb);
  const bufferIndex = ownBuffer(json);
  if (bufferIndex === -1) {
    throw new Error("glb: no embedded buffer");
  }

  const chunks: Uint8Array[] = [bin];
  let { length } = bin;
  const bufferViews = json.bufferViews ?? [];
  const properties: Record<string, TableProperty> = {};
  const schema: Record<string, SchemaProperty> = {};
  const enums: Record<string, SchemaEnum> = {};
  /** appends one buffer view (8-byte aligned) and returns its index */
  const append = (bytes: Uint8Array): number => {
    const offset = pad(length, 8);
    chunks.push(new Uint8Array(offset - length), bytes);
    length = offset + bytes.length;
    bufferViews.push({
      buffer: bufferIndex,
      byteOffset: offset,
      byteLength: bytes.length,
    });
    return bufferViews.length - 1;
  };
  for (const [name, column] of Object.entries(table.properties)) {
    if (column.type === "ENUM") {
      const { enumDef, indices } = enumColumn(column.values);
      enums[name] = enumDef;
      properties[name] = {
        values: append(
          new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength)
        ),
      };
      schema[name] = { type: "ENUM", enumType: name, noData: ENUM_NONE };
      continue;
    }
    if (column.type === "STRING") {
      const { bytes, offsets } = stringColumn(column.values);
      properties[name] = {
        values: append(bytes),
        stringOffsets: append(
          new Uint8Array(offsets.buffer, offsets.byteOffset, offsets.byteLength)
        ),
        stringOffsetType: "UINT32",
      };
      schema[name] = { type: "STRING" };
      continue;
    }
    const { values } = column;
    properties[name] = {
      values: append(
        new Uint8Array(values.buffer, values.byteOffset, values.byteLength)
      ),
    };
    schema[name] = {
      type: column.type,
      componentType: column.componentType,
      ...("noData" in column && column.noData !== undefined
        ? { noData: column.noData, default: column.noData }
        : {}),
    };
  }
  const total = pad(length, 4);
  chunks.push(new Uint8Array(total - length));
  json.bufferViews = bufferViews;
  (json.buffers ?? [])[bufferIndex].byteLength = total;
  json.extensions = {
    ...json.extensions,
    EXT_structural_metadata: {
      schema: {
        id: "bridge",
        classes: { [table.className]: { properties: schema } },
        ...(Object.keys(enums).length > 0 ? { enums } : {}),
      },
      propertyTables: [
        { class: table.className, count: table.count, properties },
      ],
    },
  };
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      prim.extensions = {
        ...prim.extensions,
        EXT_mesh_features: {
          featureIds: [
            { featureCount: table.count, attribute: 0, propertyTable: 0 },
          ],
        },
      };
    }
  }
  json.extensionsUsed = [
    ...new Set([
      ...(json.extensionsUsed ?? []),
      "EXT_mesh_features",
      "EXT_structural_metadata",
    ]),
  ];

  return writeGlb(json, chunks);
}
