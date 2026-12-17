/**
 * Whose the line is while the boot waits for its tile: the bytes the first
 * picture needs — the boot tile's coarse ground, its far buildings and that
 * ground's rasters — and nothing else. The stream's order
 * (stream-order.ts) asks for them first, but a few downloads run side by
 * side and share the line evenly: on 5 Mbit the boot tile's far buildings
 * (2 MB), asked for at second 3, were there at second 17, beside its full
 * buildings, its fine ground and two neighbours' ground and rasters. So
 * every other tile content waits here (`wait`) until those bytes are in.
 *
 * The line is held from the first boot download the stream makes (`claim`)
 * until the boot tile's ground has its rasters (`groundIn`) and no boot
 * download is under way, or until `end` (the boot's tile has landed, the
 * boot is over). A boot whose tile the stream never asks for holds
 * nothing, and one whose ground never reports lets go `GRACE_MS` after
 * its last download: a line held for good would be a boot that never
 * ends. No THREE, no DOM.
 */
import { CONTENT_RANK, contentRank } from "./stream-order";
import { abortError } from "./task-gate";

/** How long the line stays held after the last boot download, for the
 *  next to be asked for (the ground's rasters, once its glTF is parsed). */
export const GRACE_MS = 4000;

export interface BootLine {
  /** a boot starts on `tile`: the line is its tile's from the first claim */
  begin: (tile: string) => void;
  /** `url` is one of the boot's downloads and starts now: call the result
   *  when it has ended, either way. Null for any other download. */
  claim: (url: string) => (() => void) | null;
  /** the boot is over: the line is everyone's */
  end: () => void;
  /** `tile`'s ground has its rasters */
  groundIn: (tile: string) => void;
  /** whether other downloads wait now */
  held: () => boolean;
  /** resolves once the line is free (at once when it is); rejects with
   *  the abort when `signal` fires first */
  wait: (signal?: AbortSignal) => Promise<void>;
}

/** Whether a download belongs to what the first picture of `tile` needs:
 *  its coarse ground, its far buildings, and any raster of the tile, as a
 *  pack or a PNG (a fine level's are asked for only once its glTF is in,
 *  which waits). The file a mesh pack shares (the buildings' table) is
 *  asked for inside its pack's claim and never waits
 *  (tile-content-fetch.ts). */
export function isBootDownload(url: string, tile: string): boolean {
  const name = url.slice(url.lastIndexOf("/") + 1);
  if (!(name.includes(`_${tile}.`) || name.includes(`_${tile}_`))) {
    return false;
  }
  const rank = contentRank(name);
  if (rank === CONTENT_RANK.coarse || rank === CONTENT_RANK.cityFar) {
    return true;
  }
  return rank === CONTENT_RANK.other && /\.(?:png|rpk)(?:$|\?)/u.test(name);
}

type Later = (run: () => void, ms: number) => () => void;

const timeout: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

export function createBootLine(later: Later = timeout): BootLine {
  let tile: string | null = null;
  let claims = 0;
  let claimed = false;
  let ground = false;
  let stopGrace: (() => void) | null = null;
  const waiters = new Set<() => void>();

  const end = () => {
    tile = null;
    stopGrace?.();
    stopGrace = null;
    for (const free of waiters) {
      free();
    }
  };
  const settle = () => {
    if (claims > 0 || tile === null) {
      return;
    }
    if (ground) {
      end();
      return;
    }
    stopGrace?.();
    stopGrace = later(end, GRACE_MS);
  };
  const held = () => tile !== null && claimed;

  return {
    begin(next) {
      end();
      tile = next;
      claims = 0;
      claimed = false;
      ground = false;
    },
    claim(url) {
      const mine = tile;
      if (mine === null || !isBootDownload(url, mine)) {
        return null;
      }
      claims += 1;
      claimed = true;
      stopGrace?.();
      stopGrace = null;
      let done = false;
      return () => {
        // (a claim of a boot that has ended, or begun again, counts for none)
        if (done || tile !== mine) {
          done = true;
          return;
        }
        done = true;
        claims -= 1;
        settle();
      };
    },
    end,
    groundIn(landed) {
      if (tile === null || landed !== tile) {
        return;
      }
      ground = true;
      settle();
    },
    held,
    async wait(signal) {
      if (!held()) {
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const leave = () => {
          waiters.delete(free);
          reject(abortError(signal));
        };
        const free = () => {
          waiters.delete(free);
          signal?.removeEventListener("abort", leave);
          resolve();
        };
        if (signal?.aborted) {
          reject(abortError(signal));
          return;
        }
        waiters.add(free);
        signal?.addEventListener("abort", leave, { once: true });
      });
    },
  };
}
