/**
 * Variants of a design (ADR 0054): several whole designs picked at once —
 * a .glb, an .ifc, a .3dm each — become variants the bar over the picture
 * switches between, one in the city at a time; a placement file
 * (`<name>.lage.json`) goes with the design of its name. Anything else
 * among the picked files (a .gltf's resources, a plan's companions) makes
 * them one design, as before. Also what their bar and their comparison say
 * of them: their titles without what they share, their facts side by side.
 * No THREE, no DOM.
 */
import type { DesignFact } from "./design-brief";

/** The formats a single file holds a whole design in. */
const WHOLE = /\.(?:glb|ifc|3dm)$/iu;
const PLACEMENT = /\.lage\.json$/iu;

/** The placement files a design goes with, its own first: the panel saves
 *  `a.lage.json` for a.glb, but `a.ifc.lage.json` for a.ifc. */
const placementsOf = (design: string) =>
  [design, design.replace(WHOLE, "")].map((name) =>
    `${name}.lage.json`.toLowerCase()
  );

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
    const own = placementsOf(design.name)
      .map((name) => placements.find((p) => p.name.toLowerCase() === name))
      .find(Boolean);
    return own ? [design, own] : [design];
  });
}

/** A variant's short mark in a comparison: A, B, C … */
export function variantMark(index: number): string {
  return String.fromCodePoint(65 + (index % 26));
}

/** What separates a title's parts: a dash between spaces, a colon, a bar. */
const TITLE_PART = /\s+[–—|-]\s+|:\s+/u;

/** The first word of a title's first part, and what follows that part. */
function headAndRest(title: string): { head: string; rest: string } {
  const at = TITLE_PART.exec(title);
  const [head] = (at ? title.slice(0, at.index) : title).split(" ");
  return { head, rest: at ? title.slice(at.index + at[0].length).trim() : "" };
}

/**
 * Titles as they tell variants apart: without the leading parts all of
 * them share ("Carolabrücke – LAP" and "Carolabrücke – GRASSL" are "LAP"
 * and "GRASSL"), a part shared but for its tail counting too ("Carolabrücke
 * 3.0"). A title that would be left empty stays whole.
 */
export function shortTitles(titles: readonly string[]): string[] {
  if (titles.length < 2) {
    return [...titles];
  }
  let out = [...titles];
  for (;;) {
    const cut = out.map(headAndRest);
    const [{ head }] = cut;
    if (head === "" || cut.some((t) => t.head !== head || t.rest === "")) {
      return out;
    }
    out = cut.map((t) => t.rest);
  }
}

/** The facts of several designs by label, in the order they first come:
 *  each design's value, null where its file says none. */
export function factRows(
  designs: readonly (readonly DesignFact[])[]
): { label: string; values: (string | null)[] }[] {
  const labels = [...new Set(designs.flatMap((d) => d.map((f) => f.label)))];
  return labels.map((label) => ({
    label,
    values: designs.map((d) => d.find((f) => f.label === label)?.value ?? null),
  }));
}
