/**
 * The kinds of picture *Frag die Stadt*'s `zeige` takes (Regie statt
 * Chat, A2), instead of one aerial view for every answer: mark what is
 * in the picture already, a facade from low in front with the sun
 * behind, an overview of several places, the view from here turned only.
 * Which one an answer gets: the model's `bild`, else marking where the
 * places stand in the picture already, else the overview. Pure.
 */

/** The shots, as `zeige`'s `bild` names them. */
export const SHOTS = ["markieren", "fassade", "ueberblick", "blick"] as const;
export type Shot = (typeof SHOTS)[number];

/** The shots a framing computes (markieren flies nowhere); *oben*, a look
 *  down from steep above, is the Detailansicht's own (card-views.tsx). */
export type FramedShot = Exclude<Shot, "markieren"> | "oben";

/** A `bild` value checked, or null. */
export function shotOf(value: unknown): Shot | null {
  return SHOTS.find((s) => s === value) ?? null;
}

/**
 * What `zeige` does with `asked` (the model's `bild`, or none) when the
 * places stand `inPicture` already or not: mark them (no flight), or the
 * shot to frame.
 */
export function shotToTake(asked: Shot | null, inPicture: boolean): Shot {
  if (asked === null || asked === "markieren") {
    return inPicture ? "markieren" : "ueberblick";
  }
  return asked;
}
