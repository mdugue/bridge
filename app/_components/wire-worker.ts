/**
 * The wire worker: a tile's packs unpacked off the scene's thread — a
 * mesh pack to its plain glb (lib/city/mesh-pack.ts), a raster pack to
 * its bytes (lib/city/raster-pack.ts) — and handed back without a copy.
 * Started by wire-client.ts, one job at a time.
 */
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { unpackMesh } from "@/lib/city/mesh-pack";
import { unpackRaster } from "@/lib/city/raster-pack";
import type { WireJob, WireReply } from "./wire-client";

const scope = self as unknown as {
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent<WireJob>) => void
  ) => void;
  postMessage: (
    message: WireReply | { ready: true },
    transfer: Transferable[]
  ) => void;
};

async function work(job: WireJob): Promise<void> {
  try {
    if (job.kind === "mesh") {
      await MeshoptDecoder.ready;
      const glb = unpackMesh(
        job.bytes,
        MeshoptDecoder.decodeGltfBuffer,
        job.shared
      );
      scope.postMessage({ glb }, [glb.buffer]);
      return;
    }
    // (whole: nothing else runs on this thread)
    const raster = await unpackRaster(job.bytes, false);
    scope.postMessage({ raster }, [raster.data.buffer]);
  } catch (error) {
    scope.postMessage(
      { error: error instanceof Error ? error.message : String(error) },
      []
    );
  }
}

scope.addEventListener("message", ({ data }) => {
  void work(data);
});

// the script runs: from here the page hands its jobs over
scope.postMessage({ ready: true }, []);
