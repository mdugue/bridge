/**
 * A design's brief (ADR 0054): the title and the facts a glTF carries about
 * itself — its scene's name, the `extras` of its scene and its one root
 * node, its asset's copyright — in short lines for the *Entwurf* panel and
 * the part's card. Only flat values are read (a text, a number, a yes or
 * no, a list of them, or one level of such pairs); anything deeper, empty
 * or too long is left out or cut. It stays in the page like the rest of
 * the file. No THREE, no DOM.
 */

/** One fact: a label and one line. */
export interface DesignFact {
  label: string;
  value: string;
}

export interface DesignBrief {
  /** what the design calls itself, null where it names nothing */
  title: string | null;
  /** its facts in the file's order */
  facts: DesignFact[];
  /** the asset's copyright line */
  copyright: string | null;
}

/** What a glTF holds of itself, as its loader gives it. */
export interface BriefSource {
  sceneName?: string | null;
  sceneExtras?: unknown;
  /** the scene's root node, where it has exactly one */
  rootName?: string | null;
  rootExtras?: unknown;
  copyright?: unknown;
}

/** At most so many facts; a long brief stays a brief. */
export const BRIEF_FACTS = 16;
/** A line's length at most (characters); a longer one is cut. */
const LINE_MAX = 240;
const LABEL_MAX = 48;
/** Pairs within a fact at most ("Höhen: Scheitel 121,97 · …"). */
const PAIRS_MAX = 12;

const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 });

const graphemes = new Intl.Segmenter("de", { granularity: "grapheme" });

/** A text on one line cut to `max` characters, by whole graphemes. */
function cut(text: string, max: number): string {
  const line = text.replaceAll(/\s+/gu, " ").trim();
  // (never more graphemes than UTF-16 units)
  if (line.length <= max) {
    return line;
  }
  const chars = Array.from(graphemes.segment(line), (s) => s.segment);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : line;
}

/** A key as a label: `stuetzweiten_m` → "Stuetzweiten m", the file's own
 *  wording otherwise. */
function labelOf(key: string): string {
  const spaced = cut(key.replaceAll("_", " "), LABEL_MAX);
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** One value that needs no further level: a text, a number, a yes or no. */
function plain(value: unknown): string | null {
  if (typeof value === "string") {
    return value.trim() ? cut(value, LINE_MAX) : null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? number.format(value) : null;
  }
  if (typeof value === "boolean") {
    return value ? "ja" : "nein";
  }
  return null;
}

/** A list of plain values as one line, null where any is not plain. */
function listLine(values: readonly unknown[]): string | null {
  const parts = values.map(plain);
  if (parts.length === 0 || parts.includes(null)) {
    return null;
  }
  return cut(parts.join(" · "), LINE_MAX);
}

/** A plain value's line or a list's, null for anything deeper. */
const flat = (value: unknown): string | null =>
  plain(value) ?? (Array.isArray(value) ? listLine(value) : null);

/** One level of pairs as one line ("A 16,3 · C 116,3"), null where a
 *  value is deeper. */
function pairsLine(record: Record<string, unknown>): string | null {
  const entries = Object.entries(record).slice(0, PAIRS_MAX);
  const parts: string[] = [];
  for (const [key, value] of entries) {
    const shown = flat(value);
    if (shown === null) {
      return null;
    }
    parts.push(`${cut(key, LABEL_MAX)} ${shown}`);
  }
  return parts.length > 0 ? cut(parts.join(" · "), LINE_MAX) : null;
}

/** A value's line, null where it is none the brief shows. */
const lineOf = (value: unknown): string | null =>
  flat(value) ?? (isRecord(value) ? pairsLine(value) : null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** What an exporter calls a scene or a root nobody named (Blender's
 *  "Scene", three's "AuxScene", "Sketchfab_model", "RootNode"). */
const EXPORTERS_NAME =
  /^(?:(?:aux|default|sketchfab)?[ _]?(?:scene|model)|(?:scene )?root(?:[ _]?node)?|world)(?:[ ._]?\d+)?$/iu;

/** The brief of a design from what its file says of itself; null where it
 *  says nothing. */
export function designBrief(source: BriefSource): DesignBrief | null {
  const title =
    [source.sceneName, source.rootName]
      .map(plain)
      .find((name) => name !== null && !EXPORTERS_NAME.test(name)) ?? null;
  const facts: DesignBrief["facts"] = [];
  const seen = new Set<string>();
  for (const extras of [source.sceneExtras, source.rootExtras]) {
    if (!isRecord(extras)) {
      continue;
    }
    for (const [key, value] of Object.entries(extras)) {
      if (facts.length === BRIEF_FACTS) {
        break;
      }
      const line = lineOf(value);
      // the same fact twice (scene and root), or the title once more
      if (line === null || seen.has(key) || line === title) {
        continue;
      }
      seen.add(key);
      facts.push({ label: labelOf(key), value: line });
    }
  }
  const copyright = plain(source.copyright);
  if (!title && facts.length === 0 && !copyright) {
    return null;
  }
  return { title, facts, copyright };
}
