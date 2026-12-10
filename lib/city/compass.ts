/**
 * A bearing named as a compass point ("Nordosten"), as the cards and
 * Frag die Stadt's `miss` say a direction. Pure: no THREE, no DOM.
 */

/** The eight compass points a direction is named by. */
const COMPASS = [
  "Norden",
  "Nordosten",
  "Osten",
  "Südosten",
  "Süden",
  "Südwesten",
  "Westen",
  "Nordwesten",
] as const;

/** "Nordosten" for a bearing (degrees clockwise from north). */
export function towardCompass(bearing: number): string {
  const i = Math.round((((bearing % 360) + 360) % 360) / 45) % 8;
  return COMPASS[i];
}
