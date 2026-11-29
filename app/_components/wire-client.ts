import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { unpackMesh } from "@/lib/city/mesh-pack";
import type { GreyRaster } from "@/lib/city/png-raster";
import { unpackRaster } from "@/lib/city/raster-pack";
import type { DeviceTier } from "./scene-profile";
import { createWorkerClient } from "./worker-client";
import type { WorkerClient } from "./worker-client";

/**
 * A tile's packs unpacked in the wire workers (wire-worker.ts) instead of
 * on the scene's thread: a mesh pack to the plain glb the tile renderer
 * parses (lib/city/mesh-pack.ts), a raster pack to the bytes its texture
 * holds (lib/city/raster-pack.ts). A pack trades bytes on the wire for
 * work at the other end — a building tile's 0.05–0.15 s, a raster's 0.1–
 * 0.4 s — and here that work never meets a frame.
 *
 * A desktop runs two workers (the first tiles of a boot bring a dozen
 * packs at once), a phone one (`setWireTier`); a job goes to the worker
 * with fewer waiting. The packed bytes are copied over, not handed over
 * (a few megabytes at most), so a job whose worker dies is done here; the
 * result comes back without a copy. Where no worker starts the work runs
 * on the scene's thread, a raster's in slices. The line, the handshake
 * and what follows a dead worker are the one rule of the page's workers
 * (worker-client.ts).
 */
export type WireJob =
  // (`shared`: the file the pack names, lib/city/mesh-pack.ts)
  | { bytes: Uint8Array; kind: "mesh"; shared?: Uint8Array }
  | { bytes: Uint8Array; kind: "raster" };

export interface WireReply {
  error?: string;
  glb?: Uint8Array<ArrayBuffer>;
  raster?: GreyRaster;
}

type WireResult = GreyRaster | Uint8Array<ArrayBuffer>;

/** How many wire workers a tier runs. */
export const WIRE_WORKERS: Readonly<Record<DeviceTier, number>> = {
  desktop: 2,
  mobile: 1,
};

async function here(job: WireJob): Promise<WireResult> {
  if (job.kind === "mesh") {
    await MeshoptDecoder.ready;
    return unpackMesh(job.bytes, MeshoptDecoder.decodeGltfBuffer, job.shared);
  }
  return await unpackRaster(job.bytes);
}

const newClient = (): WorkerClient<WireJob, WireResult> =>
  createWorkerClient<WireJob, WireReply, WireResult>({
    name: "wire",
    start: () =>
      new Worker(new URL("./wire-worker.ts", import.meta.url), {
        type: "module",
        name: "wire",
      }),
    pack: (job) => ({ message: job, transfer: [], kept: true }),
    unpack: (reply) => {
      const out = reply.glb ?? reply.raster;
      if (!out) {
        throw new Error(`wire worker: ${reply.error ?? "failed"}`);
      }
      return out;
    },
    here,
  });

/** the workers and how many jobs each holds or has waiting */
const lanes: { client: WorkerClient<WireJob, WireResult>; busy: number }[] = [];
let wanted = WIRE_WORKERS.desktop;

/** This page's tier (tile-stream.ts): how many wire workers it runs. */
export function setWireTier(tier: DeviceTier): void {
  wanted = WIRE_WORKERS[tier];
}

async function run(job: WireJob, signal?: AbortSignal): Promise<WireResult> {
  let lane = lanes.find((l) => l.busy === 0);
  if (!lane && lanes.length < wanted) {
    lane = { client: newClient(), busy: 0 };
    lanes.push(lane);
  }
  if (!lane) {
    [lane] = lanes;
    for (const other of lanes) {
      if (other.busy < lane.busy) {
        lane = other;
      }
    }
  }
  lane.busy += 1;
  try {
    return await lane.client.run(job, signal);
  } finally {
    lane.busy -= 1;
  }
}

/** The plain glb of a mesh pack; `shared`: the bytes of the file it names
 *  (lib/city/mesh-pack.ts `meshPackShared`), where it names one. Rejects
 *  with the abort when `signal` fires before the job's turn. */
export async function unpackMeshOffThread(
  bytes: Uint8Array,
  opts: { shared?: Uint8Array; signal?: AbortSignal } = {}
): Promise<Uint8Array<ArrayBuffer>> {
  const job: WireJob = {
    kind: "mesh",
    bytes,
    ...(opts.shared ? { shared: opts.shared } : {}),
  };
  return (await run(job, opts.signal)) as Uint8Array<ArrayBuffer>;
}

/** The raster of a raster pack, as a PNG of it decodes. */
export async function unpackRasterOffThread(
  bytes: Uint8Array,
  signal?: AbortSignal
): Promise<GreyRaster> {
  return (await run({ kind: "raster", bytes }, signal)) as GreyRaster;
}

/**
 * Stops the workers before the page reloads (create-app.ts `stopWorkers`):
 * the jobs they held and those waiting end with an abort (their tiles went
 * with the scene); a later job starts a new one.
 */
export function stopWireWorkers(): void {
  for (const lane of lanes) {
    lane.client.stop();
  }
}

/** Whether a wire worker is up (a test asks: the fallback unpacks alike). */
export function wireWorkerUp(): boolean {
  return lanes.some((lane) => lane.client.up());
}
