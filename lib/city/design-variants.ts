/**
 * Variants of a design (ADR 0054): several whole designs picked at once —
 * a .glb, an .ifc, a .3dm each — become variants the *Entwurf* panel
 * switches between, one in the scene at a time; a placement file
 * (`<name>.lage.json`) goes with the design of its name. Anything else
 * among the picked files (a .gltf's resources, a plan's companions) makes
 * them one design, as before. No THREE, no DOM.
 */

/** The formats a single file holds a whole design in. */
const WHOLE = /\.(?:glb|ifc|3dm)$/iu;
const PLACEMENT = /\.lage\.json$/iu;

/** What a placement file is matched to its design by: the name without
 *  either's ending (the panel saves `a.lage.json` for a.glb, but
 *  `a.ifc.lage.json` for a.ifc), in lower case. */
const stem = (name: string) =>
  name.replace(PLACEMENT, "").replace(WHOLE, "").toLowerCase();

/** The variants among picked files: each a design and its placement file
 *  where one is picked; null where they are one design. */
export function variantGroups<T extends { name: string }>(
  files: readonly T[]
): T[][] | null {
  const designs = files.filter((f) => WHOLE.test(f.name));
  const placements = files.filter((f) => PLACEMENT.test(f.name));
  if (designs.length < 2 || designs.length + placements.length < files.length) {
    return null;
  }
  return designs.map((design) => {
    const own = placements.find((p) => stem(p.name) === stem(design.name));
    return own ? [design, own] : [design];
  });
}

/** A variant's short mark in a comparison: A, B, C … */
export function variantMark(index: number): string {
  return String.fromCodePoint(65 + (index % 26));
}
