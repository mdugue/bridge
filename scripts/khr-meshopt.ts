/**
 * EXT_meshopt_compression → KHR_meshopt_compression, with the attribute
 * streams re-encoded in meshopt's v1 codec. gltf-transform writes only the
 * EXT extension and its v0 attribute codec; KHR (ratified by Khronos in
 * 2025) allows v1, which packs our quantised attributes about 14 % smaller
 * before gzip; each stream keeps the codec that gzips smaller (`reencode`;
 * the numbers in docs/data-pipeline.md), and the normals go through its
 * octahedral filter: two components instead of three, the third is what a
 * unit vector leaves over. three's GLTFLoader and its meshopt
 * decoder read both. Index streams keep their bytes: v1 is a codec for
 * attributes.
 *
 * `toKhrMeshopt` is the last step of a glb's writing (tile-glb.ts);
 * `toExtMeshopt` hands such a glb back to gltf-transform, whose reader
 * knows only the EXT name — its decoder (meshoptimizer's) reads v1 as well.
 * Build-time only; no DOM.
 */
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import * as PMath from "../lib/city/portable-math";
import { ownBuffer, pad, readGlb, writeGlb } from "../lib/city/glb-container";

const EXT = "EXT_meshopt_compression";
const KHR = "KHR_meshopt_compression";

/** A compressed buffer view's extension (the same members in both). */
interface MeshoptView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride: number;
  count: number;
  mode: "ATTRIBUTES" | "TRIANGLES" | "INDICES";
  filter?: "NONE" | "OCTAHEDRAL" | "QUATERNION" | "EXPONENTIAL" | "COLOR";
}

interface Extended {
  extensions?: Record<string, unknown>;
}

interface MeshoptGltf {
  accessors?: { bufferView?: number; componentType: number }[];
  bufferViews?: (Extended & {
    buffer: number;
    byteOffset?: number;
    byteLength: number;
  })[];
  buffers?: (Extended & { byteLength: number; uri?: string })[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  meshes?: { primitives: { attributes: Record<string, number> }[] }[];
}

/** Renames extension `from` to `to` on every object that names it. */
function rename(json: MeshoptGltf, from: string, to: string): void {
  const swap = (names?: string[]) =>
    names?.map((name) => (name === from ? to : name));
  json.extensionsUsed = swap(json.extensionsUsed);
  json.extensionsRequired = swap(json.extensionsRequired);
  for (const holder of [...(json.bufferViews ?? []), ...(json.buffers ?? [])]) {
    if (holder.extensions?.[from] !== undefined) {
      const { [from]: ext, ...rest } = holder.extensions;
      holder.extensions = { ...rest, [to]: ext };
    }
  }
}

/** The size of `bytes` gzipped as the bake gzips a glb
 *  (scripts/prepare/context.ts `gz`). */
const gzipped = (bytes: Uint8Array): number =>
  Bun.gzipSync(bytes as Uint8Array<ArrayBuffer>, {
    level: 9,
    library: "libdeflate",
  }).length;

const BYTE = 5120;

/** The buffer views that hold 8-bit normals (x, y, z and a pad byte). */
function normalViews(json: MeshoptGltf): Set<number> {
  const views = new Set<number>();
  for (const { primitives } of json.meshes ?? []) {
    for (const { attributes } of primitives) {
      const accessor = json.accessors?.[attributes.NORMAL];
      const view = accessor?.bufferView;
      if (
        accessor?.componentType === BYTE &&
        view !== undefined &&
        json.bufferViews?.[view].extensions?.[EXT] !== undefined
      ) {
        views.add(view);
      }
    }
  }
  return views;
}

/** 8-bit normals as meshopt's octahedral filter stores them; decoding gives
 *  a reader the same four bytes a vertex, 0.2° off at the mean. */
function octahedral(raw: Uint8Array, count: number): Uint8Array {
  const bytes = new Int8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const unit = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i += 4) {
    const [x, y, z] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const l = PMath.hypot(x, y, z) || 1;
    unit.set([x / l, y / l, z / l], i);
  }
  return MeshoptEncoder.encodeFilterOct(unit, count, 4, 8);
}

/**
 * The bytes a compressed view's attribute stream holds: in v1 where that
 * gzips smaller, else as they were (v0, which KHR allows too). v1 is
 * smaller before gzip for every stream, but a TIN's positions, already
 * cache-ordered and smooth, gzip a little better in v0.
 */
function reencode(
  ext: MeshoptView,
  source: Uint8Array,
  normals: boolean
): Uint8Array {
  // (a filtered stream keeps its bytes: decoding applies the filter, and
  // the view would name it for a stream that no longer has it)
  if (ext.mode !== "ATTRIBUTES" || (ext.filter ?? "NONE") !== "NONE") {
    return source;
  }
  const { count, byteStride, mode } = ext;
  const raw = new Uint8Array(count * byteStride);
  MeshoptDecoder.decodeGltfBuffer(raw, count, byteStride, source, mode);
  const encode = (bytes: Uint8Array, version: number) =>
    MeshoptEncoder.encodeGltfBuffer(bytes, count, byteStride, mode, version);
  let v0 = source;
  let v1: Uint8Array;
  if (normals) {
    const filtered = octahedral(raw, count);
    ext.filter = "OCTAHEDRAL";
    v0 = encode(filtered, 0);
    v1 = encode(filtered, 1);
  } else {
    v1 = encode(raw, 1);
  }
  return gzipped(v1) < gzipped(v0) ? v1 : v0;
}

/**
 * The same glb under KHR_meshopt_compression, its attribute streams in
 * meshopt's v1 codec and its BIN chunk laid out anew (each view 8-byte
 * aligned, in the order of the views). A glb without EXT comes back as it
 * was. Needs `MeshoptEncoder.ready` and `MeshoptDecoder.ready`.
 */
export function toKhrMeshopt(glb: Uint8Array): Uint8Array {
  const { json, bin } = readGlb<MeshoptGltf>(glb);
  if (!(json.extensionsUsed ?? []).includes(EXT)) {
    return glb;
  }
  const own = ownBuffer(json);
  if (own === -1) {
    return glb;
  }
  const chunks: Uint8Array[] = [];
  let length = 0;
  const append = (bytes: Uint8Array): number => {
    const offset = pad(length, 8);
    chunks.push(new Uint8Array(offset - length), bytes);
    length = offset + bytes.length;
    return offset;
  };
  const slice = (offset = 0, byteLength = 0) =>
    bin.subarray(offset, offset + byteLength);
  const normals = normalViews(json);
  for (const [i, view] of (json.bufferViews ?? []).entries()) {
    const ext = view.extensions?.[EXT] as MeshoptView | undefined;
    if (ext?.buffer === own) {
      const bytes = reencode(
        ext,
        slice(ext.byteOffset, ext.byteLength),
        normals.has(i)
      );
      ext.byteOffset = append(bytes);
      ext.byteLength = bytes.length;
    } else if (view.buffer === own) {
      view.byteOffset = append(slice(view.byteOffset, view.byteLength));
    }
  }
  const total = pad(length, 4);
  chunks.push(new Uint8Array(total - length));
  (json.buffers ?? [])[own].byteLength = total;
  rename(json, EXT, KHR);
  return writeGlb(json, chunks);
}

/** A glb `toKhrMeshopt` wrote, named EXT again for gltf-transform's reader
 *  (the streams stay as they are). A glb without KHR comes back as it was. */
export function toExtMeshopt(glb: Uint8Array): Uint8Array {
  const { json, bin } = readGlb<MeshoptGltf>(glb);
  if (!(json.extensionsUsed ?? []).includes(KHR)) {
    return glb;
  }
  rename(json, KHR, EXT);
  return writeGlb(json, [bin]);
}
