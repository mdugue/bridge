import { afterAll, expect, test } from "bun:test";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { unpackMesh } from "@/lib/city/mesh-pack";
import { writeRasterPack, unpackRaster } from "@/lib/city/raster-pack";
import { packMesh } from "../../scripts/mesh-pack-write";
import { writeMeshGlb } from "../../scripts/tile-glb";
import {
  stopWireWorkers,
  unpackMeshOffThread,
  unpackRasterOffThread,
  wireWorkerUp,
} from "./wire-client";

afterAll(() => {
  stopWireWorkers();
});

/** A flat-shaded strip of walls, as a tile's soup. */
function walls(count: number) {
  const positions: number[] = [];
  const normals: number[] = [];
  for (let w = 0; w < count; w += 1) {
    const x = w * 3;
    const corners = [
      [x, 0, 0],
      [x + 3, 0, 0],
      [x + 3, 0, 4 + (w % 3)],
      [x, 0, 4 + (w % 3)],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      positions.push(...corners[k]);
      normals.push(0, -1, 0);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
  };
}

test("a mesh pack comes back from the worker as the glb unpacked here", async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const glb = await writeMeshGlb({
    ...walls(200),
    name: "walls",
    extras: {},
    weld: true,
  });
  const pack = packMesh(glb);
  const here = unpackMesh(
    pack,
    (target, count, stride, source, mode, filter) => {
      MeshoptDecoder.decodeGltfBuffer(
        target,
        count,
        stride,
        source,
        mode,
        filter
      );
    }
  );
  const there = await unpackMeshOffThread(pack);
  expect(wireWorkerUp()).toBe(true);
  expect(Buffer.compare(there, here)).toBe(0);
  // the pack was copied over, not handed over: it is still whole here
  expect(pack.length).toBeGreaterThan(0);
});

test("a raster pack comes back as its raster, several at once", async () => {
  const width = 300;
  const height = 200;
  const source = Uint8Array.from({ length: width * height }, (_, i) =>
    Math.round(128 + 100 * Math.sin((i % width) / 17) * Math.cos(i / 9000))
  );
  const pack = writeRasterPack(source, width, height, [
    { mode: "soft", near: 1 },
  ]);
  const here = await unpackRaster(pack, false);
  const there = await Promise.all(
    Array.from({ length: 5 }, async () => await unpackRasterOffThread(pack))
  );
  for (const raster of there) {
    expect([raster.width, raster.height]).toEqual([width, height]);
    expect(Buffer.compare(raster.data, here.data)).toBe(0);
  }
});

test("a job whose signal fired before its turn is not worked on", async () => {
  const gone = new AbortController();
  gone.abort();
  const failed = await unpackRasterOffThread(
    new Uint8Array(8),
    gone.signal
  ).then(
    () => null,
    (error: unknown) => error as Error
  );
  expect(failed?.name).toBe("AbortError");
});

test("bytes that are no pack fail the job, not the worker", async () => {
  const failed = await unpackRasterOffThread(new Uint8Array(32)).then(
    () => null,
    (error: unknown) => error as Error
  );
  expect(failed?.message).toContain("not a raster pack");
  expect(wireWorkerUp()).toBe(true);
});
