/**
 * Writes the test bodies of lib/city/design-norm.ts as .glb files: loaded
 * under *Eigener Entwurf*, their measures are known, so what *Frag die
 * Stadt* says of them can be checked by hand.
 *
 *   bun scripts/design-norm.ts <folder> [east north [base]]
 *
 * With a place (the site's EPSG, m NHN) each file carries it and lands
 * there; without one it lands in front of the visitor.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { NORM_BODIES } from "@/lib/city/design-norm";
import { normDocument } from "./design-norm-glb";

const [folder, ...place] = process.argv.slice(2);
const [east, north, base = 0] = place.map(Number);
if (!folder || (place.length > 0 && !(east && north))) {
  console.error("bun scripts/design-norm.ts <folder> [east north [base]]");
  process.exit(1);
}
await mkdir(folder, { recursive: true });
const io = new NodeIO();
for (const body of NORM_BODIES) {
  const file = path.join(folder, `${body.file}.glb`);
  await io.write(
    file,
    normDocument(body, east ? [east, base, -north] : undefined)
  );
  console.error(file);
}
