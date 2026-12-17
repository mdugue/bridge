/** The renderer's requests through the viewer's one fetch. */
import { TILE_FETCH_BUDGET_MS } from "@/lib/city/fetch-retry";
import { isMeshPack, meshPackShared } from "@/lib/city/mesh-pack";
import { CONTENT_RANK, contentRank } from "@/lib/city/stream-order";
import { abortError } from "@/lib/city/task-gate";
import type { AheadRequest } from "./boot-ahead";
import { bootLine } from "./boot-line";
import { eitherSignal, fetchBytes } from "./fetch-optional";
import type { FetchedBytes } from "./fetch-optional";
import { pageView } from "./page-view";
import { unpackMeshOffThread } from "./wire-client";

/** Rejects with the abort once `signal` fires, after `then`; `stop` ends
 *  the watch. */
function whenAborted(
  signal: AbortSignal,
  then: () => void
): { gone: Promise<never>; stop: () => void } {
  const watching = new AbortController();
  const gone = new Promise<never>((_resolve, reject) => {
    const leave = () => {
      then();
      reject(abortError(signal));
    };
    if (signal.aborted) {
      leave();
    } else {
      signal.addEventListener("abort", leave, {
        once: true,
        signal: watching.signal,
      });
    }
  });
  gone.catch(() => {
    // (read by its race, or not at all)
  });
  return { gone, stop: () => watching.abort() };
}

/**
 * Every request the renderer makes — the tileset and each tile's content —
 * through the viewer's one fetch (fetch-optional.ts `fetchBytes`): a
 * network failure is retried while the page is visible, so a tile that hit
 * a blip stays loading (its coarse level shown, the boot waiting) instead
 * of failing; one that gives up is brought back later (tile-retry.ts). The
 * `.glbp.gz` content is pre-gzipped (static hosts do not compress binary
 * types) and inflated natively inside the retries — unless the host already
 * did (isGzipped). It is a mesh pack (lib/city/mesh-pack.ts), unpacked to
 * the plain glb it stands for in the wire workers (wire-client.ts), off
 * this thread; the file a pack shares with another (a tile's buildings,
 * far and near: their feature table) is fetched beside it, once while
 * either is on its way (`SHARED_KEPT`). Content comes back as its bytes, which the renderer
 * parses as they are (no Response to copy them through again); JSON as a
 * Response, which the renderer reads itself; a status no retry fixes as an
 * empty Response with that status, which the renderer reports.
 *
 * What the boot asked for ahead (boot-ahead.ts: the tileset, the boot
 * tile's first contents) is taken from there, once each, instead of asked
 * again; one the network failed there is asked here, with its retries.
 * While those first contents and their ground's rasters are on the line,
 * every other tile content waits for it (boot-line.ts); the file a pack
 * shares is asked for inside its pack's claim and waits for nothing, or
 * the boot tile's far buildings would wait for their own table.
 */
/** How many shared files stay at hand after their fetch: a tile's near
 *  buildings follow its far ones, whose table is theirs (a megabyte or
 *  two each; past these the browser's cache has them). */
const SHARED_KEPT = 2;

export class ContentFetchPlugin {
  name = "BRIDGE_CONTENT_FETCH";
  /** the shared files asked for last, by URL, the newest last */
  private readonly shared = new Map<string, Promise<Uint8Array>>();
  /** aborts every request in flight when the stream goes (dispose) */
  private readonly aborter = new AbortController();
  /** a request the boot already made for a URL, handed over once */
  private readonly ahead?: (url: string) => AheadRequest | undefined;

  constructor(ahead?: (url: string) => AheadRequest | undefined) {
    this.ahead = ahead;
  }

  /**
   * What the boot already asked for, when it was answered. A request the
   * tile no longer wants (`signal`: the renderer dropped it) is stopped
   * and rejects with the abort, as its own fetch would — not waited out,
   * nor asked a second time.
   */
  private async early(
    url: string,
    signal: AbortSignal
  ): Promise<FetchedBytes | null> {
    const request = this.ahead?.(url);
    if (!request) {
      return null;
    }
    const watch = whenAborted(signal, request.abort);
    let got: FetchedBytes | null = null;
    try {
      got = await Promise.race([request.got, watch.gone]);
    } catch (error) {
      if (signal.aborted) {
        throw error;
      }
      // failed there (or the boot let it go): asked here, with its retries
    } finally {
      watch.stop();
    }
    // (a status came through the same fetch and its retries: none fixes it)
    return got;
  }

  /**
   * The file a pack at `url` shares (`name`, beside it), fetched as the
   * contents are; asked once while it is kept. A fetch that fails is
   * forgotten: the next pack that names it asks again.
   */
  private async sharedFile(url: string, name: string): Promise<Uint8Array> {
    const { href } = new URL(name, new URL(url, pageView.href));
    let file = this.shared.get(href);
    this.shared.delete(href);
    if (!file) {
      // (the stream's signal alone: the tile that asks first may leave
      // while the tile's other content still waits for the file)
      const { signal } = this.aborter;
      file = (async () => {
        const got =
          (await this.early(href, signal)) ??
          (await fetchBytes(href, {
            signal,
            budgetMs: TILE_FETCH_BUDGET_MS,
            gunzip: href.endsWith(".gz"),
          }));
        if (!got.ok) {
          throw new Error(`Failed to fetch ${href}: HTTP ${got.status}`);
        }
        return got.bytes;
      })();
      file.catch(() => {
        if (this.shared.get(href) === file) {
          this.shared.delete(href);
        }
      });
    }
    this.shared.set(href, file);
    for (const old of this.shared.keys()) {
      if (this.shared.size <= SHARED_KEPT) {
        break;
      }
      this.shared.delete(old);
    }
    return await file;
  }

  /** The plain glb of a mesh pack fetched from `url`. */
  private async unpacked(
    url: string,
    pack: Uint8Array,
    signal: AbortSignal
  ): Promise<ArrayBuffer> {
    const name = meshPackShared(pack);
    const shared = name ? { shared: await this.sharedFile(url, name) } : {};
    signal.throwIfAborted();
    const glb = await unpackMeshOffThread(pack, { ...shared, signal });
    return glb.buffer;
  }

  async fetchData(
    url: string,
    options: RequestInit
  ): Promise<Response | ArrayBuffer> {
    const { signal, ...init } = options;
    const either = eitherSignal(signal, this.aborter.signal);
    // until the boot tile's first bytes are in the line is theirs: every
    // other tile content waits (boot-line.ts)
    const boots = bootLine.claim(url);
    try {
      if (!boots && contentRank(url) !== CONTENT_RANK.other) {
        await bootLine.wait(either.signal);
      }
      const got =
        (await this.early(url, either.signal)) ??
        (await fetchBytes(url, {
          signal: either.signal,
          budgetMs: TILE_FETCH_BUDGET_MS,
          gunzip: url.endsWith(".gz"),
          init,
        }));
      if (!got.ok) {
        return new Response(null, { status: got.status });
      }
      if (new URL(url, pageView.href).pathname.endsWith(".json")) {
        return new Response(got.bytes, { status: got.status });
      }
      return isMeshPack(got.bytes)
        ? await this.unpacked(url, got.bytes, either.signal)
        : got.bytes.buffer;
    } finally {
      boots?.();
      either.release();
    }
  }

  dispose(): void {
    this.shared.clear();
    this.aborter.abort();
  }
}
