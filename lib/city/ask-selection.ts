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

/** A name a card's properties carry, if any. */
function nameIn(props: unknown): string | undefined {
  const name = (props as { name?: unknown } | null)?.name;
  return typeof name === "string" && name.trim() ? name.trim() : undefined;
}

/** What an open card shows, as a question names it; null for what the
 *  city's knowledge has nothing on (traffic, counts, a design). */
export function askSelection(inquiry: Inquiry): AskSelection | null {
  if (inquiry.kind === "building") {
    const { facts } = inquiry.picked;
    const name = facts.name || facts.addr;
    return {
      art: "Gebäude",
      id: facts.buildingId,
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

/** The questions the card offers about what it shows. */
export function selectionQuestions(selection: AskSelection): string[] {
  switch (selection.art) {
    case "Gebäude": {
      return ["Erzähl mir von diesem Gebäude.", "Was steht daneben?"];
    }
    case "Denkmal": {
      return ["Wer oder was ist das?", "Was steht daneben?"];
    }
    case "Baum": {
      return ["Erzähl mir von diesem Baum.", "Was steht daneben?"];
    }
    default: {
      return ["Erzähl mir davon.", "Was steht daneben?"];
    }
  }
}

const shortText = (v: unknown, max: number) =>
  typeof v === "string" && v.length <= max && !/[\n\r]/u.test(v)
    ? v
    : undefined;

const metres = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v) : undefined;

/** The selection the visitor header carries, checked; undefined for none
 *  or anything else. */
export function parseAskSelection(v: unknown): AskSelection | undefined {
  if (typeof v !== "object" || v === null) {
    return undefined;
  }
  const s = v as Record<string, unknown>;
  const art = shortText(s.art, 24);
  if (!art || !ARTS.has(art)) {
    return undefined;
  }
  const id = shortText(s.id, 80);
  const name = shortText(s.name, 120);
  const x = metres(s.x);
  const y = metres(s.y);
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
