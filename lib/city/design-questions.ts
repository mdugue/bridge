/**
 * The questions offered about a loaded design, and what goes out with an
 * answer. Apart from the chat's other starters (ask-starters.ts), which the
 * designs' bar and the *Entwurf* panel would otherwise bring along.
 */

/** What of a design reaches the visitor's AI provider, as the page says it
 *  where a design is asked about (ADR 0054, the privacy page). */
export const DESIGN_GOES_OUT =
  "Gemessen wird auf diesem Gerät. Mit der Antwort gehen Titel, Lage, Maße und Messwerte des Entwurfs an deinen KI-Anbieter, aus der Karte eines Bauteils auch dessen Name, nie die Datei oder ihre Geometrie.";

/** What one asks of a loaded design (ADR 0054), the likeliest first:
 *  `miss_entwurf` answers each. The designs' bar and the chat's first
 *  questions offer them. */
export function designQuestions(designs: number): string[] {
  if (designs < 1) {
    return [];
  }
  return designs > 1
    ? [
        "Welche Variante nimmt den Nachbarn am wenigsten Sonne?",
        "Vergleich die Maße der Varianten.",
        "Welche Variante verdeckt von hier die wenigsten Wahrzeichen?",
      ]
    : [
        "Wem nimmt der Entwurf Sonne?",
        "Wie hoch und wie groß ist der Entwurf?",
        "Welche Wahrzeichen verdeckt der Entwurf von hier?",
      ];
}
