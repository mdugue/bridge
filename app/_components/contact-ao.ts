/**
 * three's ground-truth ambient occlusion, its program built once.
 *
 * Every pipeline that reads the occlusion (the lens blur's copy, the motion
 * blur, the last pass, each picture style) sets the node up again, and each
 * `setup` of three's writes the material's code anew: the same but for a
 * helper function named by a running number, so no program was ever found
 * again. Four builds a start, 0.28 s each in the GPU process of an M1 Max
 * with a cold shader cache.
 */
import GTAONode from "three/addons/tsl/display/GTAONode.js";
import type { Node, NodeBuilder } from "three/webgpu";

export class ContactAo extends GTAONode {
  private built: Node | null = null;

  override setup(builder: NodeBuilder): Node {
    this.built ??= super.setup(builder) as Node;
    return this.built;
  }
}
