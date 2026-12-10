/**
 * *Frag die Stadt* at the Detailansicht (ADR 0056): what the open card
 * shows, as the card's question sends it with the visitor's pose
 * (`x-frag-ort`), the questions the card offers about it, and what the
 * server's briefing says of it (`ausgewaehlt`). A building goes by its
 * `gml:id`, which the Stadtwissen keys its buildings by; a monument, a
 * tree or a bridge by where it stands. Pure, and free of the Stadtwissen:
 * the card imports it (the briefing's side is `selectionFacts` in
 * `ask-briefing.ts`).
 */
import type { Inquiry } from "./inquiry";

/** What the Detailansicht shows, as a question names it. */
export interface AskSelection {
  /** Gebäude, Denkmal, Baum, Brücke */
  art: string;
  /** the Stadtwissen's id of it, where the card knows it */
  id?: string;
  name?: string;
  /** where it stands (the site's CRS, whole metres) */
  x?: number;
  y?: number;
}

const ARTS = new Set(["Gebäude", "Denkmal", "Baum", "Brücke"]);

const at = (p: readonly [number, number] | undefined) =>
  p ? { x: Math.round(p[0]), y: Math.round(p[1]) } : {};

/** The longest name and id a question carries (the server's caps): a
 *  longer one would push the pose out of its header. */
const NAME_CHARS = 120;
const ID_CHARS = 80;

const capped = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** A name a card's properties carry, if any. */
function nameIn(props: unknown): string | undefined {
  const name = (props as { name?: unknown } | null)?.name;
  return typeof name === "string" && name.trim()
    ? capped(name.trim(), NAME_CHARS)
    : undefined;
}

/** What an open card shows, as a question names it; null for what the
 *  city's knowledge has nothing on (traffic, counts, a design). */
export function askSelection(inquiry: Inquiry): AskSelection | null {
  if (inquiry.kind === "building") {
    const { facts } = inquiry.picked;
    const name = capped(facts.name || facts.addr, NAME_CHARS);
    return {
      art: "Gebäude",
      ...(facts.buildingId.length <= ID_CHARS ? { id: facts.buildingId } : {}),
      ...(name ? { name } : {}),
      ...at(inquiry.at),
    };
  }
  if (inquiry.kind === "monument" || inquiry.kind === "bridge") {
    const name = nameIn(inquiry.properties);
    return {
      art: inquiry.kind === "monument" ? "Denkmal" : "Brücke",
      ...(name ? { name } : {}),
      ...at(inquiry.position),
    };
  }
  if (inquiry.kind === "tree") {
    return { art: "Baum", ...at(inquiry.position) };
  }
  return null;
}

/** The first question by kind; any other kind asks plainly. */
const FIRST_QUESTION: Readonly<Record<string, string>> = {
  Baum: "Erzähl mir von diesem Baum.",
  Denkmal: "Wer oder was ist das?",
  Gebäude: "Erzähl mir von diesem Gebäude.",
};

/** The questions the card offers about what it shows. */
export function selectionQuestions(selection: AskSelection): string[] {
  return [
    FIRST_QUESTION[selection.art] ?? "Erzähl mir davon.",
    "Was steht daneben?",
  ];
}

/** A word a header may carry: one short line of text. */
export const headerText = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.length <= max && !/[\n\r]/u.test(v)
    ? v
    : undefined;

/** A number a header may carry: finite, rounded to metres. */
export const headerMetres = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v) : undefined;

/** The selection the visitor header carries, checked; undefined for none
 *  or anything else. */
export function parseAskSelection(v: unknown): AskSelection | undefined {
  if (typeof v !== "object" || v === null) {
    return undefined;
  }
  const s = v as Record<string, unknown>;
  const art = headerText(s.art, 24);
  if (!art || !ARTS.has(art)) {
    return undefined;
  }
  const id = headerText(s.id, ID_CHARS);
  const name = headerText(s.name, NAME_CHARS);
  const x = headerMetres(s.x);
  const y = headerMetres(s.y);
  return {
    art,
    ...(id ? { id } : {}),
    ...(name ? { name } : {}),
    ...(x === undefined || y === undefined ? {} : { x, y }),
  };
}

/** Whether two selections are the same thing: an answer's `zeige` picks
 *  anew what the card already showed (a new inquiry, the same thing). */
export function sameSelection(a: AskSelection, b: AskSelection): boolean {
  if (a.art !== b.art) {
    return false;
  }
  if (a.id || b.id) {
    return a.id === b.id;
  }
  return (
    a.x !== undefined &&
    a.y !== undefined &&
    b.x !== undefined &&
    b.y !== undefined &&
    Math.abs(a.x - b.x) <= 2 &&
    Math.abs(a.y - b.y) <= 2
  );
}
