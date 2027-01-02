/**
 * A full-screen pass whose programs can be built off the frame.
 *
 * three's `RenderPipeline` builds its graph and makes its pipeline inside
 * its first `render`, synchronously: a second and more on a cold shader
 * cache, with the scene, and the page it is composited into, standing
 * still. Its quad is private, so nothing outside can compile it ahead.
 * This is the same quad with a `compile` (post-stack.ts `prepareStyle`:
 * the picture styles' passes, which most visits never draw).
 */
import { NodeMaterial, QuadMesh } from "three/webgpu";
import type { RenderTarget, WebGPURenderer } from "three/webgpu";
import { compileInto, compileInTurn } from "./compile-lanes";
import type { V4 } from "./shader-chunks";

export interface PostPass {
  /** draws `node` over the current target */
  render: () => void;
  /** its programs, built once for `into`'s attachments (not its size);
   *  `width`: see `compileInTurn` */
  compile: (into: RenderTarget, width: number) => Promise<void>;
  dispose: () => void;
}

export function createPostPass(
  renderer: WebGPURenderer,
  node: V4,
  name: string
): PostPass {
  const material = new NodeMaterial();
  material.name = name;
  material.fragmentNode = node;
  const quad = new QuadMesh(material);
  let compiling: Promise<void> | null = null;
  let disposed = false;
  return {
    // not `quad.render`: that draws with a vertex node of its own, so the
    // compile below would have built another program
    render: () => {
      renderer.render(quad, quad.camera);
    },
    compile: async (into, width) => {
      compiling ??= compileInTurn(
        renderer,
        async () => {
          if (!disposed) {
            await compileInto(
              renderer,
              into,
              async () => await renderer.compileAsync(quad, quad.camera)
            );
          }
        },
        width
      );
      await compiling;
    },
    dispose: () => {
      disposed = true;
      material.dispose();
    },
  };
}
