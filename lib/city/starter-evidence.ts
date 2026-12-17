/**
 * What the twin knows of a landmark that its first questions may rest on
 * (Regie statt Chat, B: a question only where its answer is), apart from
 * the questions themselves: the page reads it with the landmarks, before
 * the card and its questions load. Pure.
 */
import type { WikidataFacts, WikidataProperty } from "./stadtwissen";

/** What the twin knows of a landmark that a first question may ask
 *  for (Regie statt Chat, B: a question only where its answer is). */
export const BELEGE = [
  "architekt",
  "entstehung",
  "benannt",
  "baustil",
  "spitzname",
] as const;
export type Beleg = (typeof BELEGE)[number];

/** A landmark as the tileset lists it (site CRS), with what the twin
 *  knows of it where the read route said (`belege`). */
export interface StarterLandmark {
  belege?: readonly Beleg[];
  name: string;
  x: number;
  y: number;
}

/** The facts a landmark's first questions may rest on, by the
 *  Wikidata statements that carry them. */
const BELEG_CLAIMS: Record<Beleg, readonly WikidataProperty[]> = {
  architekt: ["P84"],
  entstehung: ["P571", "P1619"],
  benannt: ["P138"],
  baustil: ["P149"],
  spitzname: ["P1449"],
};

/** `{ belege }` for what a landmark's Wikidata statements hold, or
 *  nothing. */
export function belegeOf(facts: WikidataFacts | undefined): {
  belege?: Beleg[];
} {
  const claims = facts?.claims ?? {};
  const belege = BELEGE.filter((b) =>
    BELEG_CLAIMS[b].some((p) => (claims[p]?.length ?? 0) > 0)
  );
  return belege.length > 0 ? { belege } : {};
}

/** How near a landmark of the read route stands to the tileset's to be
 *  the same (m). */
const SAME_M = 80;

/**
 * The tileset's landmarks with what the read route knows of each
 * (`belege`), matched by name, or by place where the names differ.
 */
export function withEvidence(
  landmarks: readonly StarterLandmark[],
  known: readonly StarterLandmark[]
): StarterLandmark[] {
  if (known.length === 0) {
    return [...landmarks];
  }
  const byName = new Map(known.map((k) => [k.name, k]));
  return landmarks.map((lm) => {
    // by place only where a name's word is shared too („Hofkirche“ and
    // „Katholische Hofkirche“): a neighbour's facts are not its own
    const match =
      byName.get(lm.name) ??
      known.find(
        (k) =>
          Math.hypot(k.x - lm.x, k.y - lm.y) <= SAME_M &&
          sharesWord(k.name, lm.name)
      );
    return match?.belege ? { ...lm, belege: match.belege } : lm;
  });
}

/** The words of a name worth comparing: four letters or more, folded. */
function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4);
}

/** Whether two names share such a word. */
function sharesWord(a: string, b: string): boolean {
  const words = new Set(nameWords(a));
  return nameWords(b).some((w) => words.has(w));
}
