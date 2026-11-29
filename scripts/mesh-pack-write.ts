/**
 * Packs a baked glb for the wire (lib/city/mesh-pack.ts has the format and
 * its reasons): the positions pooled, the normals left to their
 * prediction, every other stream as the bake wrote it. Each choice is
 * taken only where it gzips smaller than the stream it replaces, and the
 * pack is unpacked here and compared, view by view, with what the glb
 * decodes to: a pack that would hand the viewer one different byte is an
 * error, never a file. Build-time only; no DOM.
 */
import { createHash } from "node:crypto";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import {
  meshoptOf,
  normalFrame,
  storedNormal,
  unpackMesh,
  withoutMeshopt,
  writeMeshPack,
} from "../lib/city/mesh-pack";
import type {
  MeshoptDecode,
  PackGltf,
  PackHeader,
  PackIndices,
  PackStep,
  PackStream,
} from "../lib/city/mesh-pack";
import { ownBuffer, pad, readGlb } from "./glb-container";

const INT8 = 5120;
const INT16 = 5122;
const UINT32 = 5125;

/** A pool that is most of its vertices saves nothing over their stream. */
const POOL_WORTH = 0.9;

/** The size of `bytes` gzipped as the bake gzips a pack
 *  (scripts/prepare/context.ts `gz`). */
const gzipped = (bytes: Uint8Array): number =>
  Bun.gzipSync(bytes as Uint8Array<ArrayBuffer>, {
    level: 9,
    library: "libdeflate",
  }).length;

const decode: MeshoptDecode = (target, count, stride, source, mode, filter) => {
  MeshoptDecoder.decodeGltfBuffer(target, count, stride, source, mode, filter);
};

/** `bytes` (elements of `stride`) with every element's first `unit`
 *  bytes first, then every element's next. */
function inColumns(
  bytes: Uint8Array,
  stride: number,
  unit: number
): Uint8Array {
  const count = bytes.length / stride;
  const out = new Uint8Array(bytes.length);
  for (let c = 0; c * unit < stride; c += 1) {
    for (let i = 0; i < count; i += 1) {
      for (let b = 0; b < unit; b += 1) {
        out[(c * count + i) * unit + b] = bytes[i * stride + c * unit + b];
      }
    }
  }
  return out;
}

/** The pack's streams as they are gathered. */
class Streams {
  readonly parts: Uint8Array[] = [];
  private length = 0;

  /** `bytes` as they are. */
  raw(bytes: Uint8Array): PackStream {
    const at = this.length;
    this.parts.push(bytes);
    this.length += bytes.length;
    return { at, length: bytes.length, codec: "raw" };
  }

  /** `bytes` (elements of `stride`, each of entries of `unit` bytes)
   *  column by column. */
  columns(bytes: Uint8Array, stride: number, unit: number): PackStream {
    return {
      ...this.raw(inColumns(bytes, stride, unit)),
      codec: "columns",
      count: bytes.length / stride,
      stride,
      unit,
    };
  }

  /** `bytes` (elements of `stride`) in meshopt's attribute codec where
   *  that gzips smaller, else as they are. */
  best(bytes: Uint8Array, stride: number): PackStream {
    if (stride % 4 !== 0 || bytes.length % stride !== 0 || bytes.length === 0) {
      return this.raw(bytes);
    }
    const count = bytes.length / stride;
    const coded = MeshoptEncoder.encodeGltfBuffer(
      bytes,
      count,
      stride,
      "ATTRIBUTES",
      1
    );
    if (gzipped(coded) >= gzipped(bytes)) {
      return this.raw(bytes);
    }
    return { ...this.raw(coded), codec: "vertex", count, stride };
  }
}

/** A glb's buffer views, each as it decodes. */
function plainViews(json: PackGltf, bin: Uint8Array): Uint8Array[] {
  return (json.bufferViews ?? []).map((view) => {
    const ext = meshoptOf(view);
    if (!ext) {
      const from = view.byteOffset ?? 0;
      return bin.subarray(from, from + view.byteLength);
    }
    const out = new Uint8Array(ext.count * ext.byteStride);
    const from = ext.byteOffset ?? 0;
    decode(
      out,
      ext.count,
      ext.byteStride,
      bin.subarray(from, from + ext.byteLength),
      ext.mode,
      ext.filter
    );
    return out;
  });
}

/** What a primitive's views are to the pack. */
interface Role {
  indices?: PackIndices;
  normals?: number;
  positions?: number;
}

/** The view an accessor fills alone and whole, in `stride` bytes of
 *  `componentType` a vertex; none where it shares the view or lies in it
 *  otherwise. */
function wholeView(
  json: PackGltf,
  accessor: number | undefined,
  componentType: number,
  stride: number
): number | undefined {
  const a = accessor === undefined ? undefined : json.accessors?.[accessor];
  if (a?.bufferView === undefined) {
    return undefined;
  }
  const view = json.bufferViews?.[a.bufferView];
  const users = (json.accessors ?? []).filter(
    (other) => other.bufferView === a.bufferView
  ).length;
  const fits =
    view !== undefined &&
    users === 1 &&
    a.componentType === componentType &&
    a.type === "VEC3" &&
    (a.byteOffset ?? 0) === 0 &&
    view.byteStride === stride &&
    view.byteLength === a.count * stride;
  return fits ? a.bufferView : undefined;
}

function roles(json: PackGltf): Role[] {
  return (json.meshes ?? []).flatMap((mesh) =>
    mesh.primitives.map((prim) => {
      const index =
        prim.indices === undefined ? undefined : json.accessors?.[prim.indices];
      return {
        positions: wholeView(json, prim.attributes.POSITION, INT16, 8),
        normals: wholeView(json, prim.attributes.NORMAL, INT8, 4),
        ...(index?.bufferView === undefined
          ? {}
          : {
              indices: {
                view: index.bufferView,
                byteOffset: index.byteOffset ?? 0,
                count: index.count,
                size: index.componentType === UINT32 ? 4 : 2,
              },
            }),
      };
    })
  );
}

/** The positions of `bytes` (four int16 a vertex) once each, in the order
 *  of their first use, and per vertex how far back its position was first
 *  used (0: new), as varints; none where the last int16 is not zero. */
function pooled(
  bytes: Uint8Array
): { pool: Uint8Array; refs: Uint8Array; share: number } | undefined {
  const count = bytes.length / 8;
  const p = new Int16Array(bytes.slice().buffer);
  const seen = new Map<number, number>();
  const pool: number[] = [];
  const refs: number[] = [];
  for (let v = 0; v < count; v += 1) {
    if (p[4 * v + 3] !== 0) {
      return undefined;
    }
    // three 16-bit numbers in one key (2⁴⁸ < 2⁵³)
    const key =
      (p[4 * v] + 32_768) * 2 ** 32 +
      (p[4 * v + 1] + 32_768) * 65_536 +
      (p[4 * v + 2] + 32_768);
    const next = pool.length / 4;
    let at = seen.get(key);
    if (at === undefined) {
      at = next;
      seen.set(key, at);
      pool.push(p[4 * v], p[4 * v + 1], p[4 * v + 2], 0);
    }
    let back = next - at;
    while (back >= 128) {
      refs.push((back & 127) | 128);
      back >>>= 7;
    }
    refs.push(back);
  }
  return {
    pool: new Uint8Array(Int16Array.from(pool).buffer),
    refs: Uint8Array.from(refs),
    share: pool.length / 4 / Math.max(1, count),
  };
}

/** What the baked normals differ by from their prediction: per face
 *  component whether it has one normal, and the differences (four bytes
 *  each, the last zero). */
interface NormalRests {
  faces: Uint8Array;
  flat: Uint8Array;
  smooth: Uint8Array;
}

/** The rests of `n` (four int8 a vertex) over `frame`, a vertex of a
 *  component of several normals predicted by its own triangles or, with
 *  `byRoot`, by its component's first vertex. */
function restsBy(
  n: Int8Array,
  frame: ReturnType<typeof normalFrame>,
  one: Uint8Array,
  byRoot: boolean
): NormalRests {
  const count = n.length / 4;
  const faces: number[] = [];
  const flat: number[] = [];
  const smooth: number[] = [];
  const predicted = new Int8Array(3);
  for (let v = 0; v < count; v += 1) {
    const r = frame.root[v];
    if (r === v) {
      faces.push(one[v] === 1 ? 0 : 1);
    }
    if (one[r] === 1 && r !== v) {
      continue;
    }
    const whole = r === v && (one[r] === 1 || byRoot);
    if (whole || !byRoot) {
      storedNormal(whole ? frame.face : frame.vertex, 3 * v, predicted, 0);
    } else {
      predicted.set(n.subarray(4 * r, 4 * r + 3));
    }
    (whole ? flat : smooth).push(
      (n[4 * v] - predicted[0]) & 255,
      (n[4 * v + 1] - predicted[1]) & 255,
      (n[4 * v + 2] - predicted[2]) & 255,
      0
    );
  }
  return {
    faces: Uint8Array.from(faces),
    flat: Uint8Array.from(flat),
    smooth: Uint8Array.from(smooth),
  };
}

const restsCost = (r: NormalRests): number =>
  gzipped(r.faces) + gzipped(r.flat) + gzipped(r.smooth);

/** The normals' rests, predicted the way that gzips smaller; none where a
 *  normal's fourth byte is not zero. */
function normalRests(
  normals: Uint8Array,
  positions: Uint8Array,
  indices: Uint16Array | Uint32Array
): (NormalRests & { byRoot: boolean; cost: number }) | undefined {
  const count = normals.length / 4;
  const n = new Int8Array(normals.slice().buffer);
  const frame = normalFrame(
    new Int16Array(positions.slice().buffer),
    4,
    indices,
    count
  );
  /** per root: 1 while every vertex of its component has its normal */
  const one = new Uint8Array(count);
  for (let v = 0; v < count; v += 1) {
    if (n[4 * v + 3] !== 0) {
      return undefined;
    }
    const r = frame.root[v];
    if (r === v) {
      one[v] = 1;
    } else if (
      n[4 * v] !== n[4 * r] ||
      n[4 * v + 1] !== n[4 * r + 1] ||
      n[4 * v + 2] !== n[4 * r + 2]
    ) {
      one[r] = 0;
    }
  }
  const byVertex = restsBy(n, frame, one, false);
  const byRoot = restsBy(n, frame, one, true);
  const vertexCost = restsCost(byVertex);
  const rootCost = restsCost(byRoot);
  return rootCost < vertexCost
    ? { ...byRoot, byRoot: true, cost: rootCost }
    : { ...byVertex, byRoot: false, cost: vertexCost };
}

/** A primitive's triangles out of its view's decoded bytes. */
function trianglesOf(
  bytes: Uint8Array,
  { byteOffset, count, size }: PackIndices
): Uint16Array | Uint32Array {
  const own = bytes.slice(byteOffset, byteOffset + count * size);
  return size === 4
    ? new Uint32Array(own.buffer, 0, count)
    : new Uint16Array(own.buffer, 0, count);
}

/**
 * The views of a glb no accessor reads (a building tile's feature table),
 * as one file several packs can share: its bytes, and each view's stream
 * in it by the digest of what the view holds.
 */
export interface SharedViews {
  blob: Uint8Array<ArrayBuffer>;
  streams: ReadonlyMap<string, PackStream>;
  /** per attribute (its glTF name): the pool of its distinct tuples in
   *  the file, and each tuple's place in it */
  tuples: ReadonlyMap<string, SharedTuples>;
}

interface SharedTuples {
  places: ReadonlyMap<string, number>;
  pool: PackStream;
  stride: number;
}

/** The attributes worth pooling: every view one attribute other than the
 *  positions and normals fills alone, by the attribute's name. */
function attributeViews(json: PackGltf): Map<number, string> {
  const out = new Map<number, string>();
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      for (const [name, accessor] of Object.entries(prim.attributes)) {
        const view = json.accessors?.[accessor]?.bufferView;
        const users = (json.accessors ?? []).filter(
          (a) => a.bufferView === view
        ).length;
        if (
          view !== undefined &&
          users === 1 &&
          name !== "POSITION" &&
          name !== "NORMAL"
        ) {
          out.set(view, name);
        }
      }
    }
  }
  return out;
}

const tupleKey = (bytes: Uint8Array, at: number, stride: number): string =>
  String.fromCodePoint(...bytes.subarray(at, at + stride));

/** A zigzag varint of `value` onto `out`. */
function pushSigned(out: number[], value: number): void {
  let coded = ((value << 1) ^ (value >> 31)) >>> 0;
  while (coded >= 128) {
    out.push((coded & 127) | 128);
    coded >>>= 7;
  }
  out.push(coded);
}

/**
 * The distinct tuples of `bytes` (elements of `stride`) in the order of
 * their first use, and per element its tuple's place as the difference
 * from the element before. With `places`, the tuples are another pool's:
 * none where one of them is not in it.
 */
function tupled(
  bytes: Uint8Array,
  stride: number,
  places?: ReadonlyMap<string, number>
): { places: Map<string, number>; pool: Uint8Array; refs: Uint8Array } | null {
  const count = bytes.length / stride;
  const own = new Map<string, number>(places);
  const pool: number[] = [];
  const refs: number[] = [];
  let before = 0;
  for (let i = 0; i < count; i += 1) {
    const key = tupleKey(bytes, i * stride, stride);
    let at = own.get(key);
    if (at === undefined) {
      if (places) {
        return null;
      }
      at = own.size;
      own.set(key, at);
      pool.push(...bytes.subarray(i * stride, (i + 1) * stride));
    }
    pushSigned(refs, at - before);
    before = at;
  }
  return {
    places: own,
    pool: Uint8Array.from(pool),
    refs: Uint8Array.from(refs),
  };
}

/** The entries a pooled attribute's columns are cut in: int16 where its
 *  elements are a whole number of them. */
const unitOf = (stride: number): number => (stride % 2 === 0 ? 2 : 1);

const digest = (bytes: Uint8Array): string =>
  createHash("sha1").update(bytes).digest("hex");

/** The indices of the views no accessor reads. */
function rawViews(json: PackGltf): number[] {
  const read = new Set((json.accessors ?? []).map((a) => a.bufferView));
  return [...(json.bufferViews ?? []).keys()].filter((i) => !read.has(i));
}

/** The raw views of `glb` as a file to share (`SharedViews`); needs the
 *  meshopt codec ready, as `packMesh` does. */
export function sharedViews(glb: Uint8Array): SharedViews {
  const { json, bin } = readGlb<PackGltf>(glb);
  const plain = plainViews(json, bin);
  const gathered = new Streams();
  const streams = new Map<string, PackStream>();
  for (const i of rawViews(json)) {
    const key = digest(plain[i]);
    if (!streams.has(key)) {
      streams.set(key, gathered.best(plain[i], 4));
    }
  }
  // an attribute whose tuples pool smaller than its own stream gzips:
  // the pool here, for every pack whose tuples are among them
  const tuples = new Map<string, SharedTuples>();
  for (const [i, name] of attributeViews(json)) {
    const stride = json.bufferViews?.[i]?.byteStride ?? 0;
    const found = stride > 0 && !tuples.has(name) && tupled(plain[i], stride);
    if (
      found &&
      gzipped(inColumns(found.pool, stride, unitOf(stride))) +
        gzipped(found.refs) <
        bakedCost({ json, bin, plain }, i)
    ) {
      tuples.set(name, {
        places: found.places,
        pool: gathered.columns(found.pool, stride, unitOf(stride)),
        stride,
      });
    }
  }
  return {
    blob: new Uint8Array(Buffer.concat(gathered.parts)),
    streams,
    tuples,
  };
}

interface Packing {
  bin: Uint8Array;
  json: PackGltf;
  plain: Uint8Array[];
  /** the views another file holds, by index, where the pack shares one */
  shared: Map<number, PackStream>;
  /** the file the pack shares, where it shares one */
  sharing?: SharedViews;
  steps: PackStep[];
  streams: Streams;
}

/** The step that makes view `i` of what the bake wrote: its own meshopt
 *  stream, or the bytes it decodes to where those gzip smaller (the
 *  facade's four numbers repeat over a wall: gzip finds that, meshopt's
 *  deltas hide it). */
function asBaked(p: Packing, i: number): PackStep {
  const view = p.json.bufferViews?.[i];
  const ext = view && meshoptOf(view);
  const elsewhere = p.shared.get(i);
  if (elsewhere) {
    return { kind: "shared", view: i, stream: elsewhere };
  }
  if (!ext) {
    return { kind: "plain", view: i, stream: p.streams.best(p.plain[i], 4) };
  }
  const from = ext.byteOffset ?? 0;
  const baked = p.bin.subarray(from, from + ext.byteLength);
  const asTuples = tupleStep(p, i);
  if (asTuples) {
    return asTuples;
  }
  if (ext.mode === "ATTRIBUTES" && gzipped(p.plain[i]) < gzipped(baked)) {
    return { kind: "plain", view: i, stream: p.streams.raw(p.plain[i]) };
  }
  return {
    kind: "decoded",
    view: i,
    count: ext.count,
    stride: ext.byteStride,
    mode: ext.mode,
    ...(ext.filter ? { filter: ext.filter } : {}),
    stream: p.streams.raw(baked),
  };
}

/**
 * The attribute of view `i` as its distinct tuples and per vertex which
 * one: against the pool of the file the pack shares where every tuple is
 * in it, else against a pool of its own where that is smaller than the
 * view's stream either way it could go.
 */
function tupleStep(p: Packing, i: number): PackStep | undefined {
  const name = attributeViews(p.json).get(i);
  const stride = p.json.bufferViews?.[i]?.byteStride ?? 0;
  if (name === undefined || stride === 0) {
    return undefined;
  }
  const count = p.plain[i].length / stride;
  const elsewhere = p.sharing?.tuples.get(name);
  const against =
    elsewhere?.stride === stride
      ? tupled(p.plain[i], stride, elsewhere.places)
      : null;
  if (elsewhere && against) {
    return {
      kind: "tuples",
      view: i,
      count,
      stride,
      pool: elsewhere.pool,
      refs: p.streams.raw(against.refs),
      shared: true,
    };
  }
  const own = tupled(p.plain[i], stride);
  if (!own) {
    return undefined;
  }
  const unit = unitOf(stride);
  const cost = gzipped(inColumns(own.pool, stride, unit)) + gzipped(own.refs);
  if (cost >= Math.min(bakedCost(p, i), gzipped(p.plain[i]))) {
    return undefined;
  }
  return {
    kind: "tuples",
    view: i,
    count,
    stride,
    pool: p.streams.columns(own.pool, stride, unit),
    refs: p.streams.raw(own.refs),
  };
}

/** The bytes view `i` costs as the bake wrote it, gzipped. */
function bakedCost(
  p: Pick<Packing, "bin" | "json" | "plain">,
  i: number
): number {
  const view = p.json.bufferViews?.[i];
  const ext = view && meshoptOf(view);
  if (!ext) {
    return gzipped(p.plain[i]);
  }
  const from = ext.byteOffset ?? 0;
  return gzipped(p.bin.subarray(from, from + ext.byteLength));
}

/** The positions of view `i` pooled, where that is smaller. */
function poolStep(p: Packing, i: number): PackStep | undefined {
  const got = pooled(p.plain[i]);
  if (!got || got.share > POOL_WORTH) {
    return undefined;
  }
  const pool = MeshoptEncoder.encodeGltfBuffer(
    got.pool,
    got.pool.length / 8,
    8,
    "ATTRIBUTES",
    1
  );
  if (gzipped(pool) + gzipped(got.refs) >= bakedCost(p, i)) {
    return undefined;
  }
  return {
    kind: "pool",
    view: i,
    count: p.plain[i].length / 8,
    pool: {
      ...p.streams.raw(pool),
      codec: "vertex",
      count: got.pool.length / 8,
      stride: 8,
    },
    refs: p.streams.raw(got.refs),
  };
}

/** The normals of a primitive left to their prediction, where that is
 *  smaller. */
function normalStep(p: Packing, role: Role): PackStep | undefined {
  const { indices, normals, positions } = role;
  if (normals === undefined || positions === undefined || !indices) {
    return undefined;
  }
  const rests = normalRests(
    p.plain[normals],
    p.plain[positions],
    trianglesOf(p.plain[indices.view], indices)
  );
  if (!rests) {
    return undefined;
  }
  if (rests.cost >= bakedCost(p, normals)) {
    return undefined;
  }
  return {
    kind: "normals",
    view: normals,
    count: p.plain[normals].length / 4,
    positions,
    indices,
    faces: p.streams.raw(rests.faces),
    flat: p.streams.best(rests.flat, 4),
    smooth: p.streams.best(rests.smooth, 4),
    ...(rests.byRoot ? { smoothBy: "root" as const } : {}),
  };
}

/** The unpacked glb's JSON: every view plain in one buffer, 8-byte
 *  aligned in the views' order, the meshopt extension gone. */
function plainJson(json: PackGltf, plain: readonly Uint8Array[]): PackGltf {
  let length = 0;
  const bufferViews = (json.bufferViews ?? []).map((view, i) => {
    const { extensions, ...rest } = view;
    const others = Object.fromEntries(
      Object.entries(extensions ?? {}).filter(
        ([name]) => !name.endsWith("_meshopt_compression")
      )
    );
    const byteOffset = pad(length, 8);
    length = byteOffset + plain[i].length;
    return {
      ...rest,
      buffer: 0,
      byteOffset,
      byteLength: plain[i].length,
      ...(Object.keys(others).length > 0 ? { extensions: others } : {}),
    };
  });
  const out: PackGltf = {
    ...json,
    bufferViews,
    buffers: [{ byteLength: pad(length, 4) }],
  };
  const used = withoutMeshopt(json.extensionsUsed);
  const required = withoutMeshopt(json.extensionsRequired);
  delete out.extensionsUsed;
  delete out.extensionsRequired;
  if (used?.length) {
    out.extensionsUsed = used;
  }
  if (required?.length) {
    out.extensionsRequired = required;
  }
  return out;
}

/**
 * The glb as a mesh pack (not gzipped). Needs `MeshoptEncoder.ready` and
 * `MeshoptDecoder.ready`. With `shared`, every raw view of the glb that
 * the file `shared.name` holds is left to it. Throws where the pack does
 * not unpack to what the glb decodes to.
 */
export function packMesh(
  glb: Uint8Array,
  shared?: SharedViews & { name: string }
): Uint8Array<ArrayBuffer> {
  const { json, bin } = readGlb<PackGltf>(glb);
  if (ownBuffer(json) === -1) {
    throw new Error("packMesh: the glb has no buffer of its own");
  }
  const plain = plainViews(json, bin);
  const elsewhere = new Map<number, PackStream>();
  for (const i of shared ? rawViews(json) : []) {
    const stream = shared?.streams.get(digest(plain[i]));
    if (stream) {
      elsewhere.set(i, stream);
    }
  }
  const p: Packing = {
    json,
    bin,
    plain,
    shared: elsewhere,
    ...(shared ? { sharing: shared } : {}),
    steps: [],
    streams: new Streams(),
  };
  const all = roles(json);
  const taken = new Set<number>();
  for (const role of all) {
    const step = normalStep(p, role);
    if (step) {
      p.steps.push(step);
      taken.add(step.view);
    }
  }
  const positionViews = new Set(
    all.flatMap((role) =>
      role.positions === undefined ? [] : [role.positions]
    )
  );
  for (const i of plain.keys()) {
    if (!taken.has(i)) {
      const pooledStep = positionViews.has(i) ? poolStep(p, i) : undefined;
      p.steps.push(pooledStep ?? asBaked(p, i));
    }
  }
  const shares =
    elsewhere.size > 0 ||
    p.steps.some((step) => step.kind === "tuples" && step.shared);
  const header: PackHeader = {
    json: plainJson(json, plain),
    ...(shared && shares ? { shared: shared.name } : {}),
    steps: p.steps,
  };
  const pack = writeMeshPack(header, p.streams.parts);
  proven(pack, header, plain, shared?.blob);
  return pack;
}

/** Throws unless `pack` unpacks to `plain`, view by view. */
function proven(
  pack: Uint8Array,
  header: PackHeader,
  plain: readonly Uint8Array[],
  shared?: Uint8Array
): void {
  const { bin } = readGlb<PackGltf>(unpackMesh(pack, decode, shared));
  for (const [i, view] of (header.json.bufferViews ?? []).entries()) {
    const from = view.byteOffset ?? 0;
    const got = bin.subarray(from, from + view.byteLength);
    const want = plain[i];
    if (
      got.length !== want.length ||
      !got.every((byte, k) => byte === want[k])
    ) {
      throw new Error(`packMesh: buffer view ${i} does not unpack as baked`);
    }
  }
}
