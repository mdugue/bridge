import { expect, test } from "bun:test";
import type { AheadRequest } from "./boot-ahead";
import { bootLine } from "./boot-line";
import type { FetchedBytes } from "./fetch-optional";
import { feedPageView } from "./page-view";
import { ContentFetchPlugin } from "./tile-content-fetch";

/** A request of the boot's that never answers, and whether it was stopped. */
function pending(): { request: AheadRequest; stopped: () => boolean } {
  let stopped = false;
  return {
    request: {
      abort: () => {
        stopped = true;
      },
      got: new Promise<FetchedBytes>(() => {
        // (never settles)
      }),
    },
    stopped: () => stopped,
  };
}

/** What a request failed with (null: it did not). */
async function failureOf(job: Promise<unknown>): Promise<Error | null> {
  try {
    await job;
    return null;
  } catch (error) {
    return error as Error;
  }
}

test("a tile dropped while the boot's request for it is under way stops that request and rejects", async () => {
  const { request, stopped } = pending();
  const plugin = new ContentFetchPlugin(() => request);
  const tile = new AbortController();
  const job = failureOf(
    plugin.fetchData("https://city.test/a.glb.gz", { signal: tile.signal })
  );
  tile.abort();
  const failed = await job;
  expect(failed?.name).toBe("AbortError");
  expect(stopped()).toBe(true);
});

test("the stream's end stops the boot's request a tile still waits on", async () => {
  const { request, stopped } = pending();
  const plugin = new ContentFetchPlugin(() => request);
  const job = failureOf(plugin.fetchData("https://city.test/a.glb.gz", {}));
  plugin.dispose();
  const failed = await job;
  expect(failed?.name).toBe("AbortError");
  expect(stopped()).toBe(true);
});

test("a mesh pack the boot fetched ahead comes back as the plain glb it stands for", async () => {
  const { MeshoptDecoder, MeshoptEncoder } = await import("meshoptimizer");
  const { packMesh } = await import("../../scripts/mesh-pack-write");
  const { writeMeshGlb } = await import("../../scripts/tile-glb");
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const glb = await writeMeshGlb({
    positions: Float32Array.of(
      0,
      0,
      0,
      4,
      0,
      0,
      4,
      0,
      3,
      0,
      0,
      0,
      4,
      0,
      3,
      0,
      0,
      3
    ),
    normals: Float32Array.of(
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0
    ),
    name: "wall",
    extras: {},
    weld: true,
  });
  const pack = packMesh(glb);
  // (the tests run without a document: the page a worker's scene is fed)
  feedPageView({ hidden: false, href: "https://city.test/", onLine: true });
  const plugin = new ContentFetchPlugin(() => ({
    abort: () => {
      // (nothing to stop: it has answered)
    },
    got: Promise.resolve({ ok: true, status: 200, bytes: pack }),
  }));
  const got = await plugin.fetchData("https://city.test/a.glbp.gz", {});
  const bytes = new Uint8Array(got as ArrayBuffer);
  // "glTF": what the renderer tells a glb by
  expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("glTF");
  expect(new TextDecoder().decode(pack.subarray(0, 4))).toBe("BRM1");
});

test("the file two packs share is fetched once and handed to both", async () => {
  const { MeshoptDecoder, MeshoptEncoder } = await import("meshoptimizer");
  const { packMesh, sharedViews } =
    await import("../../scripts/mesh-pack-write");
  const { writeMeshGlb } = await import("../../scripts/tile-glb");
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const glb = await writeMeshGlb({
    positions: Float32Array.of(0, 0, 0, 4, 0, 0, 4, 0, 3),
    normals: Float32Array.of(0, -1, 0, 0, -1, 0, 0, -1, 0),
    attributes: { _FEATURE_ID_0: Float32Array.of(0, 0, 0) },
    name: "city",
    extras: {},
    table: {
      className: "building",
      count: 1,
      properties: { name: { type: "STRING", values: ["Haus"] } },
    },
  });
  const shared = { ...sharedViews(glb), name: "a.table.gz" };
  const pack = packMesh(glb, shared);
  feedPageView({ hidden: false, href: "https://city.test/", onLine: true });
  const asked: string[] = [];
  const plugin = new ContentFetchPlugin((url) => {
    asked.push(url);
    return {
      abort: () => {
        // (it has answered)
      },
      got: Promise.resolve({
        ok: true,
        status: 200,
        bytes: url.endsWith("a.table.gz") ? shared.blob : pack,
      }),
    };
  });
  const [far, near] = await Promise.all([
    plugin.fetchData("https://city.test/data/a_far.glbp.gz", {}),
    plugin.fetchData("https://city.test/data/a.glbp.gz", {}),
  ]);
  for (const got of [far, near]) {
    const bytes = new Uint8Array(got as ArrayBuffer);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("glTF");
  }
  // beside the pack that names it, and once
  expect(
    asked.filter((url) => url === "https://city.test/data/a.table.gz").length
  ).toBe(1);
});

test("while the boot tile's first contents are on the line, another tile's content does not ask", async () => {
  const SPAWN = "33412_5656_2_sn";
  const far = `https://city.test/city_${SPAWN}_far.870304aa.glbp.gz`;
  const other = "https://city.test/city_33410_5656_2_sn_far.0c1d2e3f.glbp.gz";
  const farAnswer = Promise.withResolvers<FetchedBytes>();
  // (a status no retry fixes: the answer the plugin passes on without
  // reading the page's address, which a test has none of)
  const gone: FetchedBytes = {
    bytes: new Uint8Array(0),
    ok: false,
    status: 404,
  };
  const asked: string[] = [];
  const plugin = new ContentFetchPlugin((url) => {
    asked.push(url);
    return {
      abort: () => {
        // (not stopped here)
      },
      got: url === far ? farAnswer.promise : Promise.resolve(gone),
    };
  });
  bootLine.begin(SPAWN);
  try {
    const boots = plugin.fetchData(far, {});
    const waits = plugin.fetchData(other, {});
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(asked).toEqual([far]);
    farAnswer.resolve(gone);
    await boots;
    // (its ground never reports here: the boot's end frees the line)
    bootLine.end();
    await waits;
    expect(asked).toEqual([far, other]);
  } finally {
    bootLine.end();
    plugin.dispose();
  }
});

test("the boot tile's far buildings get the table they share while they hold the line", async () => {
  const { MeshoptDecoder, MeshoptEncoder } = await import("meshoptimizer");
  const { packMesh, sharedViews } =
    await import("../../scripts/mesh-pack-write");
  const { writeMeshGlb } = await import("../../scripts/tile-glb");
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const SPAWN = "33412_5656_2_sn";
  const tableName = `city_${SPAWN}.table.e4bbd2ec.gz`;
  const glb = await writeMeshGlb({
    positions: Float32Array.of(0, 0, 0, 4, 0, 0, 4, 0, 3),
    normals: Float32Array.of(0, -1, 0, 0, -1, 0, 0, -1, 0),
    attributes: { _FEATURE_ID_0: Float32Array.of(0, 0, 0) },
    name: "city",
    extras: {},
    table: {
      className: "building",
      count: 1,
      properties: { name: { type: "STRING", values: ["Haus"] } },
    },
  });
  const shared = { ...sharedViews(glb), name: tableName };
  const pack = packMesh(glb, shared);
  feedPageView({ hidden: false, href: "https://city.test/", onLine: true });
  const far = `https://city.test/data/city_${SPAWN}_far.870304aa.glbp.gz`;
  const table = `https://city.test/data/${tableName}`;
  const tableAnswer = Promise.withResolvers<FetchedBytes>();
  const asked: string[] = [];
  const plugin = new ContentFetchPlugin((url) => {
    asked.push(url);
    return {
      abort: () => {
        // (not stopped here)
      },
      got:
        url === table
          ? tableAnswer.promise
          : Promise.resolve({ ok: true, status: 200, bytes: pack }),
    };
  });
  bootLine.begin(SPAWN);
  try {
    const boots = plugin.fetchData(far, {});
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    // asked for at once, the line still the boot's
    expect(asked).toEqual([far, table]);
    expect(bootLine.held()).toBe(true);
    tableAnswer.resolve({ ok: true, status: 200, bytes: shared.blob });
    const bytes = new Uint8Array((await boots) as ArrayBuffer);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("glTF");
  } finally {
    bootLine.end();
    plugin.dispose();
  }
});
