/**
 * The questions offered about a loaded design. Apart from the chat's other
 * starters (ask-starters.ts), which the *Entwurf* panel would otherwise
 * bring into the page's first scripts a second time.
 */

/** What one asks of a loaded design (ADR 0054), the likeliest first:
 *  `miss_entwurf` answers each. The *Entwurf* panel and the chat's first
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
