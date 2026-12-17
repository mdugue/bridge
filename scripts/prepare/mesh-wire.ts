/**
 * A glb published as it travels: the mesh pack (lib/city/mesh-pack.ts),
 * gzipped. The buildings' and the terrain's steps hand their baked glb
 * here; the pack is cached on that glb's bytes and on the packer's
 * modules (bake-entries.ts `meshWire`), so a change to the packer packs
 * anew and re-bakes no mesh. A tile's object table, a glb that holds
 * nothing else, travels the same way.
 */
import { createHash } from "node:crypto";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { BAKE_ENTRIES } from "../bake-entries";
import { packMesh } from "../mesh-pack-write";
import { cacheKey, cached, publish } from "./context";

/**
 * A pack gzipped at libdeflate's highest level: 4 % smaller than at the
 * level the bake's own glbs are cached at (prepare/context.ts `gz`), for
 * a few seconds a file that every visitor then downloads.
 */
function gz(bytes: Uint8Array): Uint8Array {
  return Bun.gzipSync(bytes as Uint8Array<ArrayBuffer>, {
    level: 12,
    library: "libdeflate",
  });
}

/** The extension a gzipped mesh pack is published under, in place of the
 *  gzipped glb's `.glb.gz`. */
export const MESH_PACK_EXT = ".glbp.gz";

/** `name` (`….glb.gz`) as a mesh pack's. */
export const meshPackName = (name: string): string =>
  name.replace(/\.glb\.gz$/u, MESH_PACK_EXT);

/**
 * The gzipped glb `glb`, baked as `name`, published as a gzipped mesh
 * pack; hands back the name it is served under.
 */
export async function publishMesh(
  name: string,
  glb: Uint8Array
): Promise<string> {
  const packed = meshPackName(name);
  const key = cacheKey(
    [],
    BAKE_ENTRIES.meshWire,
    createHash("sha1").update(glb).digest("hex")
  );
  const bytes = await cached(packed, key, async () => {
    await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
    return gz(packMesh(Bun.gunzipSync(glb as Uint8Array<ArrayBuffer>)));
  });
  return publish(packed, bytes);
}
