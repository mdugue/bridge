/**
 * The test bodies of lib/city/design-norm.ts as glTF documents, for the
 * script that writes them as files (design-norm.ts) and for the e2e.
 */
import { Document } from "@gltf-transform/core";
import { normMesh } from "../lib/city/design-norm";
import type { NormBody } from "../lib/city/design-norm";

/** A body as a glTF document, its foot at `at` (x east, y up, z south). */
export function normDocument(
  body: NormBody,
  at: readonly [number, number, number] = [0, 0, 0]
): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const { positions, index } = normMesh(body);
  const primitive = doc
    .createPrimitive()
    .setAttribute(
      "POSITION",
      doc
        .createAccessor()
        .setType("VEC3")
        .setArray(positions as Float32Array<ArrayBuffer>)
        .setBuffer(buffer)
    )
    .setIndices(
      doc
        .createAccessor()
        .setType("SCALAR")
        .setArray(index as Uint32Array<ArrayBuffer>)
        .setBuffer(buffer)
    );
  const node = doc
    .createNode(body.title)
    .setMesh(doc.createMesh(body.title).addPrimitive(primitive))
    .setTranslation([...at]);
  doc.createScene(body.title).addChild(node);
  return doc;
}
