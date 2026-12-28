/**
 * *Frag die Stadt*'s Konserve (ADR 0056): questions answered ahead, so a
 * visitor without a key sees what the city guide can do. Written like the
 * walks (lib/city/walks.ts) — by Claude, from the Stadtwissen and the
 * Wikidata facts it holds — committed as `data/<site>/frag/konserve.json`,
 * checked by `scripts/konserve.test.ts` (each sentence borne out by its
 * places' facts, `ask-evidence.ts`) and published by `prepare-data.ts`
 * with each answer's places resolved (`places`). The card plays an
 * answer as it would a live one, marked as told ahead by its author. No
 * model, no key, no server. No THREE, no DOM.
 */

/** Where a site's Konserve is written, relative to its data folder. */
export const KONSERVE_DIR = "frag";
/** Its file there, and its published name under `public/data/<site>/`. */
export const KONSERVE_FILE = "konserve.json";

/** What the tileset's `extras` add for it (kept out of tileset.ts, which
 *  is in every ground's bake key; the Konserve re-bakes nothing). */
export interface KonserveExtras {
  /** the site's Konserve, relative to the tileset; absent where it has
   *  none */
  konserve?: string;
}

/** A source an answer rests on. */
export interface KonserveSource {
  label: string;
  /** an https URL */
  url: string;
}

/** A place an answer shows, as the Stadtwissen knows it (published). */
export interface KonservePlace {
  name: string;
  x: number;
  y: number;
  z?: number;
  h?: number;
  r?: number;
}

export interface KonserveAnswer {
  /** lower-case words joined by "-" */
  id: string;
  /** the question as the card offers it */
  frage: string;
  /** the answer's paragraphs */
  text: string[];
  /** the landmarks it is about (Wikidata ids the Stadtwissen holds), the
   *  first the one it is mostly about */
  orte: string[];
  quellen: KonserveSource[];
  /** follow-ups the visitor can ask with a key */
  folgefragen?: string[];
  /** `orte` as places, set by the build */
  places?: KonservePlace[];
}

export interface KonserveFile {
  site: string;
  /** the model that wrote it ("Claude Opus 5.5") */
  by: string;
  /** when, "YYYY-MM-DD" */
  written: string;
  antworten: KonserveAnswer[];
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const QID = /^Q\d+$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
/** The longest paragraph the card shows whole (characters). */
const PARAGRAPH_CHARS = 600;

const isText = (v: unknown, max = 200) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** What is wrong with one answer, each problem a line. */
function answerProblems(a: KonserveAnswer, seen: Set<string>): string[] {
  const at = `${a.id}:`;
  const out: string[] = [];
  if (typeof a.id !== "string" || !ID.test(a.id) || seen.has(a.id)) {
    out.push(`${at} id must be unique, lower-case words joined by "-"`);
  }
  seen.add(a.id);
  if (!isText(a.frage) || !/[?.]$/u.test(a.frage.trim())) {
    out.push(`${at} frage must be one short question`);
  }
  if (
    !Array.isArray(a.text) ||
    a.text.length === 0 ||
    a.text.some((p) => !isText(p, PARAGRAPH_CHARS))
  ) {
    out.push(`${at} text must be paragraphs of at most ${PARAGRAPH_CHARS}`);
  }
  if (!Array.isArray(a.orte) || a.orte.length === 0) {
    out.push(`${at} orte must name the landmark it is about`);
  } else if (a.orte.some((id) => typeof id !== "string" || !QID.test(id))) {
    out.push(`${at} orte are Wikidata ids (Q…)`);
  }
  if (
    !Array.isArray(a.quellen) ||
    a.quellen.length === 0 ||
    a.quellen.some(
      (q) =>
        !isText(q?.label) ||
        typeof q.url !== "string" ||
        !q.url.startsWith("https://")
    )
  ) {
    out.push(`${at} quellen must each have a label and an https URL`);
  }
  if (
    a.folgefragen !== undefined &&
    (!Array.isArray(a.folgefragen) || a.folgefragen.some((q) => !isText(q)))
  ) {
    out.push(`${at} folgefragen must be short questions`);
  }
  return out;
}

/** What is wrong with a Konserve as written, each problem a line. Read
 *  straight from JSON: every field is checked for its type too. Written
 *  by hand like the walks, not by a bake, so this is its schema. */
export function konserveProblems(file: KonserveFile): string[] {
  const out: string[] = [];
  if (!isText(file.site, 24) || !isText(file.by, 60)) {
    out.push("site and by must be set");
  }
  if (typeof file.written !== "string" || !DAY.test(file.written)) {
    out.push("written must be YYYY-MM-DD");
  }
  if (!Array.isArray(file.antworten) || file.antworten.length === 0) {
    return [...out, "antworten must hold at least one answer"];
  }
  const seen = new Set<string>();
  return [
    ...out,
    ...file.antworten.flatMap((a, i) =>
      typeof a === "object" && a !== null
        ? answerProblems(a, seen)
        : [`answer ${i + 1} must be an object`]
    ),
  ];
}

/** Whether a fetched file is a published Konserve (the viewer's check). */
export function isKonserve(v: unknown): v is KonserveFile {
  const f = v as Partial<KonserveFile> | null;
  return (
    typeof f === "object" &&
    f !== null &&
    typeof f.by === "string" &&
    typeof f.written === "string" &&
    DAY.test(f.written) &&
    Array.isArray(f.antworten) &&
    f.antworten.every(
      (a) =>
        typeof a?.frage === "string" &&
        Array.isArray(a.text) &&
        Array.isArray(a.quellen)
    )
  );
}

/**
 * The answers the card offers first: those about what stands nearest
 * the visitor, as many as `count`. Without a position, in written order.
 */
export function konserveNearest(
  answers: readonly KonserveAnswer[],
  at: { x: number; y: number } | null,
  count: number
): KonserveAnswer[] {
  if (!at) {
    return answers.slice(0, count);
  }
  const far = (a: KonserveAnswer) => {
    const p = a.places?.[0];
    return p ? (p.x - at.x) ** 2 + (p.y - at.y) ** 2 : Number.POSITIVE_INFINITY;
  };
  return answers.toSorted((a, b) => far(a) - far(b)).slice(0, count);
}
