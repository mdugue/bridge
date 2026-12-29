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

/** A file's name without its extension (and a placement file's `.lage`),
 *  in lower case: what a placement file is matched to its design by. */
export function designStem(name: string): string {
  return name
    .replace(/\.[^.]+$/u, "")
    .replace(/\.lage$/iu, "")
    .toLowerCase();
}

/** The variants among picked files, by index: each a design and its
 *  placement file where one is picked; null where they are one design. */
export function variantGroups(names: readonly string[]): number[][] | null {
  const mains = names.flatMap((n, i) => (WHOLE.test(n) ? [i] : []));
  const others = names.some((n) => !(WHOLE.test(n) || PLACEMENT.test(n)));
  if (mains.length < 2 || others) {
    return null;
  }
  return mains.map((i) => {
    const stem = designStem(names[i] ?? "");
    const placement = names.findIndex(
      (n) => PLACEMENT.test(n) && designStem(n) === stem
    );
    return placement === -1 ? [i] : [i, placement];
  });
}

/** A variant's short mark in a comparison: A, B, C … */
export function variantMark(index: number): string {
  return String.fromCodePoint(65 + (index % 26));
}
