/**
 * *Frag die Stadt* at the Detailansicht (ADR 0056): what the open card
 * shows, as the card's question sends it with the visitor's pose
 * (`x-frag-ort`), the questions the card offers about it, and what the
 * server's briefing says of it (`ausgewaehlt`). A building goes by its
 * `gml:id`, which the Stadtwissen keys its buildings by; a monument, a
 * tree or a bridge by where it stands; a part of the visitor's design
 * (ADR 0054) by what its card shows of it — the design's title, the
 * part's name, its size and the asked point's height — never its file,
 * its geometry or its placement. Pure, and free of the Stadtwissen:
 * the card imports it (the briefing's side is `selectionFacts` in
 * `ask-briefing.ts`).
 */
import type { Inquiry } from "./inquiry";
import type { DesignInquiry } from "./inquiry-design";

/** What the Detailansicht shows, as a question names it. */
export interface AskSelection {
  /** Gebäude, Denkmal, Baum, Brücke, Entwurf */
  art: string;
  /** the Stadtwissen's id of it, where the card knows it */
  id?: string;
  name?: string;
  /** where it stands (the site's CRS, whole metres) */
  x?: number;
  y?: number;
  /** a design's part: the design's title, as its file says it */
  entwurf?: string;
  /** a design's part: its size along the design's east, north and up
   *  (m, to a decimetre) */
  masse?: [number, number, number];
  /** a design's part: the asked point's height (m a.s.l.) and its height
   *  over the ground under it (m), to a decimetre */
  hoehe_ue_nn?: number;
  ueber_grund?: number;
}

const ARTS = new Set(["Gebäude", "Denkmal", "Baum", "Brücke", "Entwurf"]);

const at = (p: readonly [number, number] | undefined) =>
  p ? { x: Math.round(p[0]), y: Math.round(p[1]) } : {};

/** The longest name and id a question carries (the server's caps): a
 *  longer one would push the pose out of its header. */
const NAME_CHARS = 120;
const ID_CHARS = 80;
/** The longest design title a question carries. */
const TITLE_CHARS = 80;
/** The largest size or height a design's part may claim (m). */
const MOST_METRES = 10_000;

/** A length to a decimetre. */
const decimetres = (v: number) => Math.round(v * 10) / 10;

/** `text` cut to `max`; a character cut in half is mended, since half of
 *  one cannot go in a header (`encodeURIComponent` throws). */
const capped = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).toWellFormed()}…` : text;

/** A name a card's properties carry, if any. */
function nameIn(props: unknown): string | undefined {
  const name = (props as { name?: unknown } | null)?.name;
  return typeof name === "string" && name.trim()
    ? capped(name.trim(), NAME_CHARS)
    : undefined;
}

/** A part of the visitor's design, as its card shows it: named by the
 *  part's own name or kind, never by the file's name. */
function designSelection(d: DesignInquiry): AskSelection {
  const name = capped((d.part.name ?? d.part.type ?? "").trim(), NAME_CHARS);
  const [east, north, up] = d.partSize;
  return {
    art: "Entwurf",
    ...(name ? { name } : {}),
    ...at(d.position),
    ...(d.design ? { entwurf: capped(d.design, TITLE_CHARS) } : {}),
    ...(east > 0 || north > 0 || up > 0
      ? { masse: [decimetres(east), decimetres(north), decimetres(up)] }
      : {}),
    hoehe_ue_nn: decimetres(d.height),
    ...(d.aboveGround === null
      ? {}
      : { ueber_grund: decimetres(Math.max(0, d.aboveGround)) }),
  };
}

/** What an open card shows, as a question names it; null for what the
 *  city's knowledge has nothing on (traffic, counts). */
export function askSelection(inquiry: Inquiry): AskSelection | null {
  if (inquiry.kind === "design") {
    return designSelection(inquiry);
  }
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
  Entwurf: "Wie fügt sich das in die Umgebung ein?",
  Gebäude: "Erzähl mir von diesem Gebäude.",
};

/** The questions the card offers about what it shows. */
export function selectionQuestions(selection: AskSelection): string[] {
  return [
    FIRST_QUESTION[selection.art] ?? "Erzähl mir davon.",
    selection.art === "Entwurf"
      ? "Wem nimmt der Entwurf Sonne?"
      : "Was steht daneben?",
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

/** A design's length a header may carry: finite, within reason, to a
 *  decimetre. */
const headerLength = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= MOST_METRES
    ? decimetres(v)
    : undefined;

/** What a design's part carries beyond a name and a place, checked. */
function designFields(
  s: Record<string, unknown>
): Pick<AskSelection, "entwurf" | "masse" | "hoehe_ue_nn" | "ueber_grund"> {
  const entwurf = headerText(s.entwurf, TITLE_CHARS);
  const masse = Array.isArray(s.masse) ? s.masse.map(headerLength) : [];
  const hoehe = headerLength(s.hoehe_ue_nn);
  const ueber = headerLength(s.ueber_grund);
  return {
    ...(entwurf ? { entwurf } : {}),
    ...(masse.length === 3 && masse.every((m) => m !== undefined && m >= 0)
      ? { masse: masse as [number, number, number] }
      : {}),
    ...(hoehe === undefined ? {} : { hoehe_ue_nn: hoehe }),
    ...(ueber === undefined ? {} : { ueber_grund: ueber }),
  };
}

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
    ...(art === "Entwurf" ? designFields(s) : {}),
  };
}

/** Whether two metres are known and say the same place. */
const near = (a: number | undefined, b: number | undefined): boolean =>
  a !== undefined && b !== undefined && Math.abs(a - b) <= 2;

/** Whether two selections are the same thing: an answer's `zeige` picks
 *  anew what the card already showed (a new inquiry, the same thing). */
export function sameSelection(a: AskSelection, b: AskSelection): boolean {
  if (a.art !== b.art) {
    return false;
  }
  if (a.id || b.id) {
    return a.id === b.id;
  }
  // (a design's parts stand over one another)
  const level =
    a.art !== "Entwurf" ||
    (a.name === b.name && near(a.hoehe_ue_nn, b.hoehe_ue_nn));
  return level && near(a.x, b.x) && near(a.y, b.y);
}
