/**
 * A full-screen pass whose programs can be built off the frame.
 *
 * three's `RenderPipeline` builds its graph and makes its pipeline inside
 * its first `render`, synchronously: a second and more on a cold shader
 * cache, with the scene, and the page it is composited into, standing
 * still. Its quad is private, so nothing outside can compile it ahead.
 * This is the same with the quad in the open (post-stack.ts
 * `prepareStyle`: the picture styles' passes, which most visits never
 * draw).
 */
import { NodeMaterial, QuadMesh } from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";
import type { V4 } from "./shader-chunks";

export interface PostPass {
  /** for `compileAsync` with its own camera, as `render` draws it */
  quad: QuadMesh;
  /** draws `node` over the current target */
  render: () => void;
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
  return {
    quad,
    // not `quad.render`, which lends the material a vertex node of its own
    // for the call: drawn as it was compiled
    render: () => {
      renderer.render(quad, quad.camera);
    },
    dispose: () => {
      material.dispose();
    },
  };
}
