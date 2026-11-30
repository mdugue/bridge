/**
 * A tile's glTF as it travels: the same glb, with what a flat-shaded mesh
 * says many times said once. `unpackMesh` hands back a plain glb (no
 * meshopt, one buffer) whose every buffer view holds, bit for bit, what
 * the baked glb's views decode to — the pack is lossless, and nothing
 * behind the fetch knows it was there.
 *
 * What it takes out:
 *
 * - **Positions.** A building's wall, its neighbour and the roof over them
 *   each bring the corner they share (flat shading: a vertex per face).
 *   The pack keeps each position once, in the order the vertices first
 *   use it, and per vertex which one it is (`pool`): 40 % of a building
 *   tile's vertices are new positions, 46 % of a kerb's.
 * - **Normals.** A face's normal follows from its triangles. The pack
 *   keeps what the baked normal differs by from the one computed here —
 *   once per face where the face has one normal (`normals`: the faces of
 *   a component of triangles that share vertices), per vertex where it is
 *   smooth (the terrain), against the component's first vertex where a
 *   few faces hang together (the buildings) — mostly zeros. The prediction is integer sums
 *   and one square root a normal, the same on every engine.
 *
 * - **Attributes that repeat.** A wall's vertices carry the same few
 *   numbers (its length, its doors, its eave; a place along it per
 *   column). The pack keeps each tuple once and per vertex which one it
 *   is (`tuples`).
 * - **What a tile's two contents both hold.** A tile's buildings come as
 *   two contents (far off simplified, near as baked) with one table of
 *   their objects, and the far content's facade tuples are among the
 *   near one's. Both travel once, as a file of its own both packs name
 *   (`shared`): the far content brings it, the near one finds it fetched.
 *
 * Every other view keeps the stream the bake wrote (meshopt's, decoded
 * here), or the bytes it decodes to where those gzip smaller; a raw one
 * goes through meshopt's attribute codec where that gzips smaller.
 * `packMesh` proves each pack by unpacking it
 * (scripts/mesh-pack-write.ts). The pack is gzipped as the glb was.
 * No THREE, no DOM; the meshopt codec is handed in.
 */

const MESHOPT = ["KHR_meshopt_compression", "EXT_meshopt_compression"];

/** "BRM1": a mesh pack, version 1. */
const MAGIC = 0x31_4d_52_42;
const GLB_MAGIC = 0x46_54_6c_67;
const JSON_CHUNK = 0x4e_4f_53_4a;
const BIN_CHUNK = 0x00_4e_49_42;

const pad = (n: number, to: number): number => Math.ceil(n / to) * to;

/** meshopt's decoder for a glTF buffer view (meshoptimizer's
 *  `decodeGltfBuffer`, three's bundled one alike). */
export type MeshoptDecode = (
  target: Uint8Array,
  count: number,
  stride: number,
  source: Uint8Array,
  mode: string,
  filter?: string
) => void;

/**
 * A run of bytes in the pack: as they are, in meshopt's attribute codec
 * (`vertex`: `count` elements of `stride` bytes), or column by column
 * (`columns`: every element's first `unit` bytes, then every element's
 * next — a table of int16 gzips smaller a column at a time).
 */
export interface PackStream {
  at: number;
  codec: "columns" | "raw" | "vertex";
  count?: number;
  length: number;
  stride?: number;
  /** the bytes of a column's entry (`columns`) */
  unit?: number;
}

/** Where a primitive's triangles lie in the unpacked glb. */
export interface PackIndices {
  /** bytes into the view */
  byteOffset: number;
  count: number;
  /** 2 or 4 bytes an index */
  size: number;
  view: number;
}

/** How one buffer view of the unpacked glb is made. */
export type PackStep =
  | {
      kind: "decoded";
      count: number;
      filter?: string;
      mode: string;
      stream: PackStream;
      stride: number;
      view: number;
    }
  | { kind: "plain"; stream: PackStream; view: number }
  // (a stream of the file the pack shares, `PackHeader.shared`)
  | { kind: "shared"; stream: PackStream; view: number }
  | {
      kind: "tuples";
      count: number;
      /** the distinct tuples; in the file the pack shares where `shared` */
      pool: PackStream;
      /** per vertex: its tuple's place in the pool, as the difference
       *  from the vertex before (zigzag, a varint) */
      refs: PackStream;
      shared?: true;
      stride: number;
      view: number;
    }
  | {
      kind: "pool";
      count: number;
      pool: PackStream;
      refs: PackStream;
      view: number;
    }
  | {
      kind: "normals";
      count: number;
      /** per face component: 0 one normal, 1 a normal a vertex */
      faces: PackStream;
      /** per one-normal component: what its normal differs by (three
       *  bytes and a zero) */
      flat: PackStream;
      indices: PackIndices;
      /** the view of the positions the normals follow from */
      positions: number;
      /** per vertex of the other components: the same */
      smooth: PackStream;
      /** what a vertex of the other components is predicted by: its own
       *  triangles (a smooth surface: the terrain), or `root`, the first
       *  vertex of its component (faces that share a few vertices: the
       *  buildings), which then stands in `flat` like a one-normal one */
      smoothBy?: "root";
      view: number;
    };

/** The glTF members the pack reads and rewrites. */
export interface PackGltf {
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: string;
  }[];
  bufferViews?: {
    buffer: number;
    byteLength: number;
    byteOffset?: number;
    byteStride?: number;
    extensions?: Record<string, unknown>;
  }[];
  buffers?: { byteLength: number; extensions?: Record<string, unknown> }[];
  extensionsRequired?: string[];
  extensionsUsed?: string[];
  meshes?: {
    primitives: { attributes: Record<string, number>; indices?: number }[];
  }[];
}

export interface PackHeader {
  /** the unpacked glb's JSON (its views laid out in one buffer) */
  json: PackGltf;
  /** the file the `shared` steps read, by its published name beside the
   *  pack's: fetched with the pack, once for every pack that names it */
  shared?: string;
  steps: PackStep[];
}

/** Whether `bytes` are a mesh pack (else a glb). */
export function isMeshPack(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) === MAGIC
  );
}

// --- the normals' prediction --------------------------------------------------

/** The triangles of a primitive (`count` indices of `size` bytes). */
function indexArray(
  bytes: Uint8Array,
  { byteOffset, count, size }: PackIndices
): Uint16Array | Uint32Array {
  // (a copy: the view need not lie on the indices' alignment)
  const own = bytes.slice(byteOffset, byteOffset + count * size);
  return size === 4
    ? new Uint32Array(own.buffer, 0, count)
    : new Uint16Array(own.buffer, 0, count);
}

/** What the normals of a mesh follow from. */
export interface NormalFrame {
  /** per vertex: the vertex its face component is named by (its lowest) */
  root: Uint32Array;
  /** per root: its component's triangles' cross products, summed */
  face: Float64Array;
  /** per vertex: its own triangles' cross products, summed */
  vertex: Float64Array;
}

/** The lowest vertex of `v`'s component, the path to it halved. */
function rootOf(parent: Uint32Array, v: number): number {
  let at = v;
  while (parent[at] !== at) {
    parent[at] = parent[parent[at]];
    at = parent[at];
  }
  return at;
}

/**
 * The face components of a mesh (triangles joined through the vertices
 * they share) and the cross products of its triangles, summed per vertex
 * and per component. `positions`: quantised, `stride` int16 a vertex (the
 * first three read). The products are whole numbers below 2⁵³, so the
 * sums are exact in any order.
 */
export function normalFrame(
  positions: Int16Array,
  stride: number,
  indices: Uint16Array | Uint32Array,
  count: number
): NormalFrame {
  const parent = new Uint32Array(count);
  for (let v = 0; v < count; v += 1) {
    parent[v] = v;
  }
  const vertex = new Float64Array(3 * count);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t];
    const b = indices[t + 1];
    const c = indices[t + 2];
    const ax = positions[a * stride];
    const ay = positions[a * stride + 1];
    const az = positions[a * stride + 2];
    const ux = positions[b * stride] - ax;
    const uy = positions[b * stride + 1] - ay;
    const uz = positions[b * stride + 2] - az;
    const vx = positions[c * stride] - ax;
    const vy = positions[c * stride + 1] - ay;
    const vz = positions[c * stride + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      vertex[3 * v] += nx;
      vertex[3 * v + 1] += ny;
      vertex[3 * v + 2] += nz;
    }
    const low = Math.min(
      rootOf(parent, a),
      rootOf(parent, b),
      rootOf(parent, c)
    );
    parent[rootOf(parent, a)] = low;
    parent[rootOf(parent, b)] = low;
    parent[rootOf(parent, c)] = low;
  }
  const face = new Float64Array(3 * count);
  for (let v = 0; v < count; v += 1) {
    const r = rootOf(parent, v);
    parent[v] = r;
    face[3 * r] += vertex[3 * v];
    face[3 * r + 1] += vertex[3 * v + 1];
    face[3 * r + 2] += vertex[3 * v + 2];
  }
  return { root: parent, face, vertex };
}

/** The unit vector of `sums[at…]` as a normal is stored (snorm8), into
 *  `out[to…]`; a zero sum is a zero normal. */
export function storedNormal(
  sums: Float64Array,
  at: number,
  out: Int8Array,
  to: number
): void {
  const x = sums[at];
  const y = sums[at + 1];
  const z = sums[at + 2];
  // (the square root is the one operation here an engine may not round
  // its own way; `Math.hypot` is)
  const squared = x * x + y * y + z * z;
  const length = Math.sqrt(squared);
  if (length === 0) {
    out[to] = 0;
    out[to + 1] = 0;
    out[to + 2] = 0;
    return;
  }
  out[to] = Math.round((x / length) * 127);
  out[to + 1] = Math.round((y / length) * 127);
  out[to + 2] = Math.round((z / length) * 127);
}

// --- unpacking ----------------------------------------------------------------

interface Unpacking {
  bin: Uint8Array;
  decode: MeshoptDecode;
  header: PackHeader;
  pack: Uint8Array;
  /** the file the pack shares (`PackHeader.shared`), where it names one */
  shared?: Uint8Array;
  /** where the pack's streams begin */
  streams: number;
}

function viewBytes(u: Unpacking, view: number): Uint8Array {
  const v = u.header.json.bufferViews?.[view];
  if (!v) {
    throw new Error(`mesh pack: no buffer view ${view}`);
  }
  return u.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
}

/** A stream's bytes, out of meshopt's codec where it is in it; `from`:
 *  the bytes the stream lies in (the pack's own streams, unless given). */
function streamBytes(
  u: Unpacking,
  s: PackStream,
  from?: Uint8Array
): Uint8Array {
  const raw = from
    ? from.subarray(s.at, s.at + s.length)
    : u.pack.subarray(u.streams + s.at, u.streams + s.at + s.length);
  if (s.codec === "raw") {
    return raw;
  }
  const count = s.count ?? 0;
  const stride = s.stride ?? 0;
  const out = new Uint8Array(count * stride);
  if (s.codec === "columns") {
    const unit = s.unit ?? 1;
    for (let c = 0; c * unit < stride; c += 1) {
      for (let i = 0; i < count; i += 1) {
        for (let b = 0; b < unit; b += 1) {
          out[i * stride + c * unit + b] = raw[(c * count + i) * unit + b];
        }
      }
    }
    return out;
  }
  u.decode(out, count, stride, raw, "ATTRIBUTES");
  return out;
}

/** The file the pack shares, or an error that names it. */
function sharedBytes(u: Unpacking): Uint8Array {
  if (!u.shared) {
    throw new Error(
      `mesh pack: the file it shares (${u.header.shared}) is not there`
    );
  }
  return u.shared;
}

/** The pooled tuples back on their vertices. */
function untuple(u: Unpacking, step: PackStep & { kind: "tuples" }): void {
  const pool = streamBytes(
    u,
    step.pool,
    step.shared ? sharedBytes(u) : undefined
  );
  const refs = streamBytes(u, step.refs);
  const out = viewBytes(u, step.view);
  const { stride } = step;
  let tuple = 0;
  let at = 0;
  for (let v = 0; v < step.count; v += 1) {
    let coded = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = refs[at];
      at += 1;
      coded |= (byte & 127) << shift;
      shift += 7;
    } while (byte >= 128);
    // (zigzag: the sign in the lowest bit)
    tuple += (coded >>> 1) ^ -(coded & 1);
    out.set(pool.subarray(tuple * stride, (tuple + 1) * stride), v * stride);
  }
}

/** The pooled positions back on their vertices (four int16 a vertex). */
function unpool(u: Unpacking, step: PackStep & { kind: "pool" }): void {
  const pool = streamBytes(u, step.pool);
  const refs = streamBytes(u, step.refs);
  const out = viewBytes(u, step.view);
  let next = 0;
  let at = 0;
  for (let v = 0; v < step.count; v += 1) {
    // how far back the position was first used (0: a new one), as a varint
    let back = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = refs[at];
      at += 1;
      back |= (byte & 127) << shift;
      shift += 7;
    } while (byte >= 128);
    const from = (back === 0 ? next : next - back) * 8;
    if (back === 0) {
      next += 1;
    }
    out.set(pool.subarray(from, from + 8), v * 8);
  }
}

/** The view's bytes as int16, wherever they lie. */
function int16Of(bytes: Uint8Array): Int16Array {
  const own = bytes.byteOffset % 2 === 0 ? bytes : bytes.slice();
  return new Int16Array(own.buffer, own.byteOffset, own.byteLength >> 1);
}

/** The normals a pack left to their prediction (four int8 a vertex). */
function unpackNormals(
  u: Unpacking,
  step: PackStep & { kind: "normals" }
): void {
  const { count } = step;
  const frame = normalFrame(
    int16Of(viewBytes(u, step.positions)),
    4,
    indexArray(viewBytes(u, step.indices.view), step.indices),
    count
  );
  const faces = streamBytes(u, step.faces);
  const flat = streamBytes(u, step.flat);
  const smooth = streamBytes(u, step.smooth);
  const bytes = viewBytes(u, step.view);
  const out = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** per root: whether its component has one normal (1) or not (2) */
  const kind = new Uint8Array(count);
  const byRoot = step.smoothBy === "root";
  let face = 0;
  let flatAt = 0;
  let smoothAt = 0;
  for (let v = 0; v < count; v += 1) {
    const r = frame.root[v];
    if (r === v) {
      kind[v] = faces[face] === 0 ? 1 : 2;
      face += 1;
    }
    if (r === v && (kind[v] === 1 || byRoot)) {
      storedNormal(frame.face, 3 * v, out, 4 * v);
      addRest(out, 4 * v, flat, flatAt);
      flatAt += 4;
    } else if (kind[r] === 1 || byRoot) {
      out[4 * v] = out[4 * r];
      out[4 * v + 1] = out[4 * r + 1];
      out[4 * v + 2] = out[4 * r + 2];
      if (kind[r] !== 1) {
        addRest(out, 4 * v, smooth, smoothAt);
        smoothAt += 4;
      }
    } else {
      storedNormal(frame.vertex, 3 * v, out, 4 * v);
      addRest(out, 4 * v, smooth, smoothAt);
      smoothAt += 4;
    }
  }
}

/** `out[to…]` plus the three bytes of `rest[at…]`, wrapping as int8. */
function addRest(
  out: Int8Array,
  to: number,
  rest: Uint8Array,
  at: number
): void {
  out[to] += rest[at];
  out[to + 1] += rest[at + 1];
  out[to + 2] += rest[at + 2];
}

function runStep(u: Unpacking, step: PackStep): void {
  switch (step.kind) {
    case "decoded": {
      const { at, length } = step.stream;
      u.decode(
        viewBytes(u, step.view),
        step.count,
        step.stride,
        u.pack.subarray(u.streams + at, u.streams + at + length),
        step.mode,
        step.filter
      );
      return;
    }
    case "plain": {
      viewBytes(u, step.view).set(streamBytes(u, step.stream));
      return;
    }
    case "shared": {
      viewBytes(u, step.view).set(streamBytes(u, step.stream, sharedBytes(u)));
      return;
    }
    case "tuples": {
      untuple(u, step);
      return;
    }
    case "pool": {
      unpool(u, step);
      return;
    }
    case "normals": {
      unpackNormals(u, step);
      return;
    }
    default: {
      throw new Error("mesh pack: unknown step");
    }
  }
}

/** The pack's header and where its streams begin. */
export function meshPackHeader(pack: Uint8Array): {
  header: PackHeader;
  streams: number;
} {
  if (!isMeshPack(pack)) {
    throw new Error("not a mesh pack");
  }
  const length = new DataView(
    pack.buffer,
    pack.byteOffset,
    pack.byteLength
  ).getUint32(4, true);
  return {
    header: JSON.parse(
      new TextDecoder().decode(pack.subarray(8, 8 + length))
    ) as PackHeader,
    streams: 8 + length,
  };
}

/** The published name of the file a pack shares (`PackHeader.shared`),
 *  beside its own; none where it is whole in itself. */
export function meshPackShared(pack: Uint8Array): string | undefined {
  return meshPackHeader(pack).header.shared;
}

/**
 * The plain glb a pack holds. `decode` is meshopt's (ready to call);
 * `shared` the bytes of the file the pack names (`meshPackShared`), for a
 * pack that names one. The normals' steps run last: they read the
 * positions and triangles the others make.
 */
export function unpackMesh(
  pack: Uint8Array,
  decode: MeshoptDecode,
  shared?: Uint8Array
): Uint8Array<ArrayBuffer> {
  const { header, streams } = meshPackHeader(pack);
  const jsonBytes = new TextEncoder().encode(JSON.stringify(header.json));
  const jsonLength = pad(jsonBytes.length, 4);
  const binLength = pad(header.json.buffers?.[0]?.byteLength ?? 0, 4);
  const glb = new Uint8Array(12 + 8 + jsonLength + 8 + binLength);
  const o = new DataView(glb.buffer);
  o.setUint32(0, GLB_MAGIC, true);
  o.setUint32(4, 2, true);
  o.setUint32(8, glb.length, true);
  o.setUint32(12, jsonLength, true);
  o.setUint32(16, JSON_CHUNK, true);
  glb.set(jsonBytes, 20);
  glb.fill(0x20, 20 + jsonBytes.length, 20 + jsonLength);
  o.setUint32(20 + jsonLength, binLength, true);
  o.setUint32(24 + jsonLength, BIN_CHUNK, true);
  const u: Unpacking = {
    bin: glb.subarray(28 + jsonLength),
    decode,
    header,
    pack,
    shared,
    streams,
  };
  for (const step of header.steps) {
    if (step.kind !== "normals") {
      runStep(u, step);
    }
  }
  for (const step of header.steps) {
    if (step.kind === "normals") {
      runStep(u, step);
    }
  }
  return glb;
}

/** A pack of `header` and its streams laid end to end. */
export function writeMeshPack(
  header: PackHeader,
  streams: readonly Uint8Array[]
): Uint8Array<ArrayBuffer> {
  const head = new TextEncoder().encode(JSON.stringify(header));
  const total = streams.reduce((sum, s) => sum + s.length, 0);
  const out = new Uint8Array(8 + head.length + total);
  const o = new DataView(out.buffer);
  o.setUint32(0, MAGIC, true);
  o.setUint32(4, head.length, true);
  out.set(head, 8);
  let at = 8 + head.length;
  for (const s of streams) {
    out.set(s, at);
    at += s.length;
  }
  return out;
}

/** The meshopt extension of a buffer view, under either name. */
export function meshoptOf(view: { extensions?: Record<string, unknown> }):
  | {
      buffer: number;
      byteLength: number;
      byteOffset?: number;
      byteStride: number;
      count: number;
      filter?: string;
      mode: string;
    }
  | undefined {
  for (const name of MESHOPT) {
    const ext = view.extensions?.[name];
    if (ext) {
      return ext as ReturnType<typeof meshoptOf>;
    }
  }
  return undefined;
}

/** `names` without the meshopt extension's. */
export const withoutMeshopt = (names?: string[]): string[] | undefined =>
  names?.filter((name) => !MESHOPT.includes(name));
