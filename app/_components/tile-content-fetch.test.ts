import { expect, test } from "bun:test";
import type { AheadRequest } from "./boot-ahead";
import { bootLine } from "./boot-line";
import type { FetchedBytes } from "./fetch-optional";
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

test("while the boot tile's first contents are on the line, another tile's content does not ask", async () => {
  const SPAWN = "33412_5656_2_sn";
  const far = `https://city.test/city_${SPAWN}_far.870304aa.glb.gz`;
  const other = "https://city.test/city_33410_5656_2_sn_far.0c1d2e3f.glb.gz";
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
