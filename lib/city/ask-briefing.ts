/**
 * *Frag die Stadt*'s briefing (ADR 0056): what the server looks up for a
 * question before the model's first turn, without a model — where the
 * visitor stands and looks, the landmark ahead with its facts, what
 * stands nearest, and the landmarks the question names with theirs — and
 * hands the model under the question. Most questions start with the same
 * lookups (where am I, `suche_stadt`, `in_der_naehe`, `fakten`); each
 * was a model turn of its own, so an answer took about four. With the
 * briefing the model can answer, show and offer follow-ups in one; the
 * tools stay for whatever it lacks. Pure: the run builds it from the
 * Stadtwissen and the request's pose.
 */
import type { AskVisitor } from "./ask-city";
import { factsOf, nearKnowledge } from "./ask-knowledge";
import type { Knowledge, KnowledgeHit } from "./ask-knowledge";
import { placeLabel } from "./ask-mentions";
import type { AskSelection } from "./ask-selection";
import { placesAround } from "./ask-starters";
import { SURFACE_MARK } from "./ask-surface";
import { foldName } from "./stadtwissen";

/** How many of the nearest entries the briefing lists. */
export const BRIEFING_NEAR = 6;
/** How far around the visitor it looks for them (m): `in_der_naehe`'s
 *  default. */
const BRIEFING_RADIUS = 120;
/** How many landmarks the question names it brings the facts of. */
const BRIEFING_NAMED = 2;
/** The shortest name a question can name a landmark by (folded). */
const NAME_MIN = 4;

/**
 * Where the briefing starts in the question's text. The model reads it
 * as the server's (the prompt says so); `questionOnly` cuts it off for
 * whatever reads the visitor's own words.
 */
export const BRIEFING_MARK = "\n\n[Vorab aus dem Stadtmodell";

/** Marks the course-so-far note under a question (`ask-history.ts`). */
export const HISTORY_MARK = "\n\n[Bisher im Gespräch";

/** The custom event that hands the card the briefing with the answer's
 *  stream, so it checks the answer against it too (`ask-evidence.ts`). */
export const BRIEFING_EVENT = "frag:vorab";

export interface Briefing {
  /** where the visitor stands and looks, rounded (absent while the
   *  scene loads) */
  besucher?: Record<string, unknown>;
  /** the landmark the view looks at, with its facts */
  voraus?: Record<string, unknown>;
  /** what stands nearest the visitor, nearest first */
  in_der_naehe?: KnowledgeHit[];
  /** the landmarks the question names, with their facts */
  genannt?: Record<string, unknown>[];
  /** what the Detailansicht shows, with its facts: "das", "davon" */
  ausgewaehlt?: Record<string, unknown>;
}

const round = (n: number | undefined) =>
  n === undefined ? undefined : Math.round(n);

/** The visitor's pose as the briefing says it: metres and degrees
 *  rounded, the rest as the card sent it. */
function poseOf(v: AskVisitor): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({
      x: round(v.x),
      y: round(v.y),
      hoehe_ue_nn: round(v.hoehe_ue_nn),
      blick_grad: round(v.blick_grad),
      modus: v.modus,
      zeit: v.zeit,
      stil: v.stil,
      ebenen: v.ebenen,
      entwurf_geladen:
        v.entwurf === undefined ? undefined : { varianten: v.entwurf },
    }).filter(([, value]) => value !== undefined)
  );
}

/**
 * The landmarks a question names, the most notable first: a landmark's
 * name or its bare form (without the city's name or a subtitle,
 * `placeLabel`) stands in the question as whole words.
 */
export function namedLandmarks(
  k: Knowledge,
  question: string,
  city: string
): Knowledge["landmarks"] {
  const asked = ` ${foldName(question)} `;
  return k.landmarks
    .filter((lm) =>
      [lm.name, placeLabel(lm.name, city)].some((name) => {
        const folded = foldName(name);
        return folded.length >= NAME_MIN && asked.includes(` ${folded} `);
      })
    )
    .toSorted((a, b) => b.links - a.links)
    .slice(0, BRIEFING_NAMED);
}

/**
 * What the server looks up for `question` before the model's first
 * turn; null when it finds nothing (no pose, no name). Each landmark's
 * facts appear once: one ahead that the question also names is the one
 * ahead.
 */
export function briefingFor(
  k: Knowledge,
  question: string,
  city: string,
  visitor: AskVisitor | null
): Briefing | null {
  const out: Briefing = {};
  let aheadId: string | null = null;
  if (visitor) {
    out.besucher = poseOf(visitor);
    const { ahead } = placesAround({
      at:
        visitor.blick_grad === undefined
          ? null
          : { x: visitor.x, y: visitor.y, headingDeg: visitor.blick_grad },
      landmarks: k.landmarks,
    });
    const lm = ahead as Knowledge["landmarks"][number] | null;
    if (lm) {
      aheadId = lm.id;
      out.voraus = factsOf(k, lm.id) ?? undefined;
    }
    const near = nearKnowledge(k, visitor.x, visitor.y, BRIEFING_RADIUS);
    if (near.length > 0) {
      out.in_der_naehe = near.slice(0, BRIEFING_NEAR);
    }
  }
  const named = namedLandmarks(k, question, city)
    .filter((lm) => lm.id !== aheadId)
    .flatMap((lm) => {
      const facts = factsOf(k, lm.id);
      return facts ? [facts] : [];
    });
  if (named.length > 0) {
    out.genannt = named;
  }
  if (visitor?.auswahl) {
    out.ausgewaehlt = selectionFacts(k, visitor.auswahl);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** How near a thing the card names must stand to an entry of the
 *  Stadtwissen to be it (m). */
const SAME_PLACE_M = 12;

/** The Stadtwissen's entry a selection is: by its id; a monument, which
 *  the card knows only by its place, as the nearest monument there. Any
 *  other kind matched by place could be its neighbour. */
function entryOf(
  k: Knowledge,
  s: AskSelection
): { id: string; facts: Record<string, unknown> } | null {
  const byId = s.id ? factsOf(k, s.id) : null;
  if (s.id && byId) {
    return { id: s.id, facts: byId };
  }
  if (s.art !== "Denkmal" || s.x === undefined || s.y === undefined) {
    return null;
  }
  const near = nearKnowledge(k, s.x, s.y, SAME_PLACE_M).find(
    (hit) => (hit.abstand ?? 0) <= SAME_PLACE_M && hit.id.startsWith("m")
  );
  const facts = near ? factsOf(k, near.id) : null;
  return near && facts ? { id: near.id, facts } : null;
}

/** What a design's part is to the model: drawn, not built (ADR 0054). */
const DESIGN_NOTE =
  "Ein Bauteil eines Entwurfs, den der Besucher in seinem Browser geladen hat: geplant, nicht gebaut, nicht im Stadtwissen. Bekannt sind nur Titel, Bauteil, Maße (Ost, Nord, Höhe in m) und die Höhe an der gefragten Stelle, wie die Karte sie zeigt; den ganzen Entwurf misst miss_entwurf, die Umgebung steht im Stadtwissen.";

/**
 * What the briefing says of the selection: the Stadtwissen's facts of
 * it, with the landmark it belongs to; else what the card said of it,
 * marked as all there is; a design's part as what the card said, marked
 * as planned.
 */
export function selectionFacts(
  k: Knowledge,
  s: AskSelection
): Record<string, unknown> {
  if (s.art === "Entwurf") {
    return { ...s, hinweis: DESIGN_NOTE };
  }
  const entry = entryOf(k, s);
  if (!entry) {
    return {
      ...s,
      hinweis: "Im Stadtwissen steht dazu nichts; nur, was die Karte zeigt.",
    };
  }
  const { id, facts } = entry;
  const wd = typeof facts.wikidata === "string" ? facts.wikidata : null;
  const landmark = wd && wd !== id ? factsOf(k, wd) : null;
  return {
    art: s.art,
    ...facts,
    ...(landmark ? { wahrzeichen: landmark } : {}),
  };
}

/** The briefing as it stands under the question. */
export function briefingText(b: Briefing): string {
  return `${BRIEFING_MARK}, vom Server nachgeschlagen, nicht vom Besucher: ${JSON.stringify(b)}]`;
}

/** The visitor's own words of a question: without a briefing. */
export function questionOnly(text: string): string {
  const ats = [BRIEFING_MARK, SURFACE_MARK, HISTORY_MARK]
    .map((m) => text.indexOf(m))
    .filter((i) => i !== -1);
  return ats.length === 0 ? text : text.slice(0, Math.min(...ats));
}

/** A question's parts without the notes among their texts. */
const texts = (parts: readonly unknown[]) =>
  parts.flatMap((p) => {
    const part = p as { content?: unknown; type?: unknown };
    if (part.type !== "text" || typeof part.content !== "string") {
      return [p];
    }
    const content = questionOnly(part.content);
    return content === "" ? [] : [{ ...part, content }];
  });

/** A question row without the server's notes, whatever its shape: as the
 *  visitor wrote it. */
function bare<T>(row: T): T {
  const r = row as { content?: unknown; parts?: unknown; role?: unknown };
  if (r.role !== "user") {
    return row;
  }
  const out: Record<string, unknown> = { ...r };
  if (typeof r.content === "string") {
    out.content = questionOnly(r.content);
  } else if (Array.isArray(r.content)) {
    out.content = texts(r.content);
  }
  if (Array.isArray(r.parts)) {
    out.parts = texts(r.parts);
  }
  return out as T;
}

/**
 * The conversation as the card keeps it: the library's snapshot at a
 * browser tool's interrupt holds the rows the model read, and the card
 * shows and sends back what it gets — the notes would stand under the
 * question on screen, count against its length and come twice.
 */
export const withoutNotes = <T>(rows: readonly T[]): T[] => rows.map(bare);

/** A note appended to one question row: to its text, or as a text part
 *  after its parts. The row itself when its shape takes none. */
function noted<T>(row: T, note: string): T {
  const r = row as { content?: unknown; parts?: unknown } & Record<
    string,
    unknown
  >;
  if (typeof r.content === "string") {
    return { ...r, content: r.content + note } as T;
  }
  if (Array.isArray(r.content)) {
    return {
      ...r,
      content: [...(r.content as unknown[]), { type: "text", content: note }],
    } as T;
  }
  if (Array.isArray(r.parts)) {
    return {
      ...r,
      parts: [...(r.parts as unknown[]), { type: "text", content: note }],
    } as T;
  }
  return row;
}

/**
 * The conversation with each question's note under it: the n-th
 * question row takes `notes[n]`, none where that is null or missing.
 * Rows are the request's own; the ones it changes are copied.
 */
export function withNotesOnQuestions<T>(
  rows: readonly T[],
  notes: readonly (string | null)[]
): T[] {
  let question = -1;
  return rows.map((r) => {
    if ((r as { role?: unknown } | null)?.role !== "user") {
      return r;
    }
    question += 1;
    const note = notes[question];
    return note ? noted(r, note) : r;
  });
}

/** The most of one briefing the card may send back (characters of its
 *  JSON): what the server builds stays far below. */
const BRIEFING_MAX_CHARS = 8000;

/**
 * The briefings the card sends back with a request, one per question in
 * order (each as the server first built it, so every request of a
 * conversation reads its questions as the first did and the provider's
 * cache holds). An entry that is no object or too long is null.
 */
export function parseBriefings(
  value: unknown,
  questions: number
): (Briefing | null)[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.slice(0, questions).map((b: unknown) => {
    if (typeof b !== "object" || b === null || Array.isArray(b)) {
      return null;
    }
    return JSON.stringify(b).length <= BRIEFING_MAX_CHARS ? b : null;
  });
}

/** The briefing event's value: the question it belongs to, counted
 *  from 0 among the conversation's questions, and the briefing. */
export interface BriefingEventValue {
  frage: number;
  vorab: Briefing;
}
