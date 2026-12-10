/**
 * A glb published as it travels: the mesh pack (lib/city/mesh-pack.ts),
 * gzipped. The buildings' and the terrain's steps hand their baked glb
 * here; the pack is cached on that glb's bytes and on the packer's
 * modules (bake-entries.ts `meshWire`), so a change to the packer packs
 * anew and re-bakes no mesh. A tile's two building contents publish
 * their one feature table as a file both packs name (`publishCity`).
 */
import { createHash } from "node:crypto";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { BAKE_ENTRIES } from "../bake-entries";
import { packMesh, sharedViews } from "../mesh-pack-write";
import type { SharedViews } from "../mesh-pack-write";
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

const sha1 = (bytes: Uint8Array): string =>
  createHash("sha1").update(bytes).digest("hex");

const gunzipped = (bytes: Uint8Array): Uint8Array =>
  Bun.gunzipSync(bytes as Uint8Array<ArrayBuffer>);

/**
 * A tile's buildings published as they travel: the gzipped glbs `near`
 * (as baked) and `far` (simplified), each as a mesh pack, and the feature
 * table both carry as one file their packs name (`….table.gz`: the raw
 * views of the near glb; a view of the far glb that is not among them
 * stays in its pack). Hands back the names they are served under.
 */
export async function publishCity(
  near: { glb: Uint8Array; name: string },
  far: { glb: Uint8Array; name: string }
): Promise<{ far: string; file: string; table: string }> {
  const bake = BAKE_ENTRIES.meshWire;
  let views: SharedViews | null = null;
  const shared = async (): Promise<SharedViews> => {
    await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
    views ??= sharedViews(gunzipped(near.glb));
    return views;
  };
  const from = sha1(near.glb);
  const tableFile = near.name.replace(/\.glb\.gz$/u, ".table.gz");
  const table = publish(
    tableFile,
    await cached(tableFile, cacheKey([], bake, from, "table"), async () => {
      const { blob } = await shared();
      return gz(blob);
    })
  );
  const packed = async (content: { glb: Uint8Array; name: string }) => {
    const name = meshPackName(content.name);
    return publish(
      name,
      await cached(
        name,
        cacheKey([], bake, sha1(content.glb), from, table),
        async () =>
          gz(
            packMesh(gunzipped(content.glb), {
              ...(await shared()),
              name: table,
            })
          )
      )
    );
  };
  return { far: await packed(far), file: await packed(near), table };
}
