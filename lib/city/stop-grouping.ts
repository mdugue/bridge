/**
 * How tram stop signs become stops (ADR 0055): the Stadtwissen bake
 * groups a tile's signs by this rule, and the counting tools join the
 * tiles' stops by it again. No THREE, no DOM.
 */

/** Two signs, or stops, of one name within this distance are one stop (m). */
export const SAME_STOP_M = 400;
