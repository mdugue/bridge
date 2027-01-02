/**
 * What a design does to the sight lines (design-sight.ts), in the few
 * words the designs' bar and their comparison have room for (ADR 0054).
 * Apart from the lines themselves: the scene works those out, only the
 * page says them. No THREE, no DOM.
 */
import { whole } from "./card-lines";
import type { SightStudy } from "./design-sight";

/** Where a landmark begins to be seen, short: "frei", "ab 47 m",
 *  "verdeckt". */
export function seenFrom(h: number | null): string {
  if (h === null) {
    return "verdeckt";
  }
  return h < 1 ? "frei" : `ab ${whole.format(h)} m`;
}

/** What a design does to a landmark that is seen today, short. `loses`:
 *  there is less of it to see. */
export interface SightWord {
  loses: boolean;
  word: string;
  /** from where it is still seen, where that is not from its foot: "ab
   *  47 m" */
  rest: string;
}

/** What the design at `k` does to a landmark, null where the scene has not
 *  worked that one out. */
export function sightWord(study: SightStudy, k: number): SightWord | null {
  const past = study.designs.at(k);
  if (k < 0 || !past) {
    return null;
  }
  const lost = Math.round(past.lost);
  if (past.from === null) {
    return { loses: true, word: "ganz verdeckt", rest: "" };
  }
  return lost < 1
    ? { loses: false, word: "wie heute", rest: "" }
    : {
        loses: true,
        word: `${whole.format(lost)} m verdeckt`,
        rest: past.from < 1 ? "" : seenFrom(past.from),
      };
}

/** Whether every design of `names` was worked out and takes nothing of
 *  it: `known` are the designs in the order of `designs`. */
export const leftAlone = (
  study: SightStudy,
  names: readonly string[],
  known: readonly string[]
): boolean =>
  names.every((n) => sightWord(study, known.indexOf(n))?.loses === false);

/** The landmark the design at `k` takes the most of, or that it takes
 *  none, in a few words; "" where the scene has not worked it out. */
export function sightSummary(
  studies: readonly SightStudy[],
  k: number
): string {
  const seen = studies.filter((s) => s.today !== null);
  if (k < 0 || studies.some((s) => !s.designs.at(k))) {
    return "";
  }
  const [worst] = seen.toSorted(
    (a, b) => b.designs[k].lost - a.designs[k].lost
  );
  const word = worst ? sightWord(worst, k) : null;
  if (word?.loses) {
    return `${worst.name}: ${word.word}`;
  }
  return seen.length > 0
    ? "verdeckt kein Wahrzeichen"
    : "kein Wahrzeichen zu sehen";
}
