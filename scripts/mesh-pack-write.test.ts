import { beforeAll, describe, expect, test } from "bun:test";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import {
  isMeshPack,
  meshPackHeader,
  meshoptOf,
  unpackMesh,
} from "../lib/city/mesh-pack";
import type { MeshoptDecode, PackGltf } from "../lib/city/mesh-pack";
import { readGlb } from "./glb-container";
import { packMesh, sharedViews } from "./mesh-pack-write";
import { simplifyGlb, writeMeshGlb } from "./tile-glb";
import type { PropertyTable } from "./tile-glb";

const decode: MeshoptDecode = (target, count, stride, source, mode, filter) => {
  MeshoptDecoder.decodeGltfBuffer(target, count, stride, source, mode, filter);
};

const gzipped = (bytes: Uint8Array): number =>
  Bun.gzipSync(bytes as Uint8Array<ArrayBuffer>, { level: 9 }).length;

/** Every buffer view of a glb as it decodes (meshopt's or plain). */
function views(glb: Uint8Array): Uint8Array[] {
  const { json, bin } = readGlb<PackGltf>(glb);
  return (json.bufferViews ?? []).map((view) => {
    const ext = meshoptOf(view);
    if (!ext) {
      const from = view.byteOffset ?? 0;
      return bin.slice(from, from + view.byteLength);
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

/** A row of `count` flat-shaded boxes (a vertex a corner a face), each its
 *  own object, as a building tile's soup. */
function boxes(count: number) {
  const positions: number[] = [];
  const normals: number[] = [];
  const ids: number[] = [];
  /** four numbers a vertex, the same over a face but for the first */
  const facade: number[] = [];
  const quad = (c: number[][], n: number[], id: number) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      positions.push(...c[k]);
      normals.push(...n);
      ids.push(id);
      facade.push((k % 2) * 900 - 450, 1200 + (id % 5) * 40, -32_767, id % 3);
    }
  };
  for (let b = 0; b < count; b += 1) {
    const x0 = b * 14 + (b % 3) * 0.37;
    const x1 = x0 + 9.2 + (b % 5);
    const y0 = (b % 4) * 1.3;
    const y1 = y0 + 11.6;
    const z1 = 6 + (b % 7) * 2.9;
    const lo = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    for (let s = 0; s < 4; s += 1) {
      const [ax, ay] = lo[s];
      const [bx, by] = lo[(s + 1) % 4];
      const length = Math.hypot(bx - ax, by - ay);
      quad(
        [
          [ax, ay, 0],
          [bx, by, 0],
          [bx, by, z1],
          [ax, ay, z1],
        ],
        [(by - ay) / length, -(bx - ax) / length, 0],
        b
      );
    }
    quad(
      lo.map(([x, y]) => [x, y, z1]),
      [0, 0, 1],
      b
    );
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    attributes: { _FEATURE_ID_0: new Float32Array(ids) },
    vectors: {
      _FACADE: { array: new Int16Array(facade), type: "VEC4" as const },
    },
  };
}

const h = (x: number, y: number) => 12 * Math.sin(x / 9) * Math.cos(y / 7);

/** A smooth hill on an n × n grid, its normals from its slope. */
function hill(n: number) {
  const positions = new Float32Array(n * n * 3);
  const normals = new Float32Array(n * n * 3);
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      const i = 3 * (r * n + c);
      positions.set([c * 2, r * 2, h(c * 2, r * 2)], i);
      const dx = (h(c * 2 + 0.5, r * 2) - h(c * 2 - 0.5, r * 2)) / 1;
      const dy = (h(c * 2, r * 2 + 0.5) - h(c * 2, r * 2 - 0.5)) / 1;
      const length = Math.hypot(dx, dy, 1);
      normals.set([-dx / length, -dy / length, 1 / length], i);
    }
  }
  const indices: number[] = [];
  for (let r = 0; r + 1 < n; r += 1) {
    for (let c = 0; c + 1 < n; c += 1) {
      const a = r * n + c;
      indices.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  }
  return { positions, normals, indices: new Uint32Array(indices) };
}

beforeAll(async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
});

describe("the mesh pack", () => {
  test("flat-shaded buildings unpack to the bytes the glb decodes to, from fewer", async () => {
    const mesh = boxes(400);
    const glb = await writeMeshGlb({
      ...mesh,
      name: "city",
      extras: { kind: "city" },
      weld: true,
      table: {
        className: "building",
        count: 400,
        properties: {
          height: {
            type: "SCALAR",
            componentType: "FLOAT32",
            values: Float32Array.from({ length: 400 }, (_, i) => 6 + i * 0.25),
          },
          name: {
            type: "STRING",
            values: Array.from({ length: 400 }, (_, i) => `Haus ${i}`),
          },
        },
      },
    });
    const pack = packMesh(glb);
    expect(isMeshPack(pack)).toBe(true);
    expect(isMeshPack(glb)).toBe(false);
    const { header } = meshPackHeader(pack);
    const kinds = header.steps.map((step) => step.kind);
    // a corner is said once, a face's normal follows from its triangles,
    // a wall's numbers are said once for all its vertices
    expect(kinds).toContain("pool");
    expect(kinds).toContain("normals");
    expect(kinds).toContain("tuples");
    expect(gzipped(pack)).toBeLessThan(gzipped(glb) * 0.8);

    const plain = unpackMesh(pack, decode);
    const { json } = readGlb<PackGltf>(plain);
    // a plain glb: one buffer, no meshopt left for the loader
    expect(json.buffers?.length).toBe(1);
    expect(json.extensionsUsed ?? []).not.toContain("KHR_meshopt_compression");
    expect(json.extensionsUsed).toContain("EXT_structural_metadata");
    expect(json.bufferViews?.every((view) => !meshoptOf(view))).toBe(true);
    const want = views(glb);
    const got = views(plain);
    expect(got.length).toBe(want.length);
    for (const [i, bytes] of want.entries()) {
      expect(Buffer.compare(got[i], bytes)).toBe(0);
    }
  });

  test("smooth ground keeps its positions and has its normals predicted", async () => {
    const glb = await writeMeshGlb({
      ...hill(96),
      name: "terrain",
      extras: { kind: "terrain" },
      reorder: true,
      children: [
        {
          ...boxes(40),
          attributes: undefined,
          vectors: undefined,
          name: "walls",
        },
      ],
    });
    const pack = packMesh(glb);
    const { header } = meshPackHeader(pack);
    const normals = header.steps.filter((step) => step.kind === "normals");
    // the hill's normals by their own triangles, the walls' by their faces
    expect(normals.length).toBe(2);
    expect(header.steps.filter((step) => step.kind === "pool").length).toBe(1);
    expect(gzipped(pack)).toBeLessThan(gzipped(glb));
    const want = views(glb);
    const got = views(unpackMesh(pack, decode));
    for (const [i, bytes] of want.entries()) {
      expect(Buffer.compare(got[i], bytes)).toBe(0);
    }
  });

  test("a tile's two contents share their table as one file", async () => {
    const table: PropertyTable = {
      className: "building",
      count: 300,
      properties: {
        tint: {
          type: "VEC3",
          componentType: "FLOAT32",
          values: Float32Array.from({ length: 900 }, (_, i) =>
            Math.fround(Math.sin(i * 12.9898) * 0.5 + 0.5)
          ),
        },
        name: {
          type: "STRING",
          values: Array.from({ length: 300 }, (_, i) => `Haus ${i * 7}`),
        },
      },
    };
    const near = await writeMeshGlb({
      ...boxes(300),
      name: "city",
      extras: { kind: "city" },
      weld: true,
      table,
    });
    const far = await simplifyGlb(near, 0.5, table);
    const shared = { ...sharedViews(near), name: "city_t.table.0a1b2c3d.gz" };
    const packs = [near, far].map((glb) => packMesh(glb, shared));
    for (const [i, pack] of packs.entries()) {
      const { header } = meshPackHeader(pack);
      expect(header.shared).toBe(shared.name);
      expect(header.steps.some((step) => step.kind === "shared")).toBe(true);
      // the far content's facade tuples are among the near one's: one pool
      const tuples = header.steps.find((step) => step.kind === "tuples");
      expect(tuples?.kind === "tuples" && tuples.shared).toBe(true);
      // without the file it names a pack does not unpack
      expect(() => unpackMesh(pack, decode)).toThrow("is not there");
      const want = views([near, far][i]);
      const got = views(unpackMesh(pack, decode, shared.blob));
      for (const [k, bytes] of want.entries()) {
        expect(Buffer.compare(got[k], bytes)).toBe(0);
      }
    }
    // the table once, not twice
    const alone = [near, far].map((glb) => gzipped(packMesh(glb)));
    const together =
      gzipped(shared.blob) + gzipped(packs[0]) + gzipped(packs[1]);
    expect(together).toBeLessThan(alone[0] + alone[1]);
  });

  test("what is no pack is refused", () => {
    expect(() => meshPackHeader(new Uint8Array(16))).toThrow("not a mesh pack");
  });
});
