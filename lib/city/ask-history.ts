/**
 * *Frag die Stadt*'s course so far, as a short note under each question
 * (Regie statt Chat, C): what was asked before, which places were shown,
 * what the view was changed to and which follow-ups were offered — so
 * the next follow-ups build on the conversation instead of repeating
 * it. Each question's note is built from the rows before it alone, so an
 * earlier question reads the same in every later request (the provider's
 * prompt cache holds). Pure.
 */
import { contentText } from "./ask-city";
import { HISTORY_MARK, questionOnly } from "./ask-briefing";

/** The most entries of each kind a note lists, the latest kept. */
const KEEP = 6;
/** The longest earlier question a note quotes. */
const QUOTE_CHARS = 80;

interface Course {
  asked: string[];
  shown: string[];
  changed: string[];
  offered: string[];
}

interface Call {
  input: Record<string, unknown>;
  name: string;
}

/** The tool calls of one row, however a client shaped it. */
function callsOf(row: Record<string, unknown>): Call[] {
  const out: Call[] = [];
  const toolCalls = Array.isArray(row.toolCalls) ? row.toolCalls : [];
  for (const c of toolCalls as {
    function?: { arguments?: unknown; name?: unknown };
  }[]) {
    const name = c.function?.name;
    if (typeof name === "string") {
      out.push({ name, input: parsed(c.function?.arguments) });
    }
  }
  const parts = Array.isArray(row.parts) ? row.parts : [];
  for (const p of parts as Record<string, unknown>[]) {
    if (p.type === "tool-call" && typeof p.name === "string") {
      out.push({ name: p.name, input: parsed(p.input ?? p.arguments) });
    }
  }
  return out;
}

function parsed(v: unknown): Record<string, unknown> {
  if (typeof v === "string") {
    try {
      const o: unknown = JSON.parse(v);
      return typeof o === "object" && o !== null
        ? (o as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof v === "object" && v !== null
    ? (v as Record<string, unknown>)
    : {};
}

/** One `bediene` step as a few words: „setStyle comic“. */
function stepWords(step: unknown): string | null {
  const s = step as { action?: unknown; args?: unknown } | null;
  if (typeof s?.action !== "string") {
    return null;
  }
  const args = Array.isArray(s.args) ? s.args.map(String).join(", ") : "";
  return `${s.action}${args ? ` ${args}` : ""}`.slice(0, 60);
}

function note(course: Course, call: Call): void {
  const { input } = call;
  if (call.name === "zeige" && Array.isArray(input.ziele)) {
    for (const z of input.ziele as { name?: unknown }[]) {
      if (typeof z?.name === "string") {
        course.shown.push(z.name);
      }
    }
  } else if (call.name === "bediene" && Array.isArray(input.schritte)) {
    for (const s of input.schritte) {
      const w = stepWords(s);
      if (w) {
        course.changed.push(w);
      }
    }
  } else if (call.name === "vorschlaege" && Array.isArray(input.fragen)) {
    for (const q of input.fragen) {
      if (typeof q === "string") {
        course.offered.push(q);
      }
    }
  }
}

const latest = (list: readonly string[]) => [...new Set(list)].slice(-KEEP);

function noteText(c: Course): string {
  const parts: Record<string, string[]> = {};
  if (c.asked.length > 0) {
    parts.gefragt = latest(c.asked);
  }
  if (c.shown.length > 0) {
    parts.gezeigt = latest(c.shown);
  }
  if (c.changed.length > 0) {
    parts.verstellt = latest(c.changed);
  }
  if (c.offered.length > 0) {
    parts.angeboten = latest(c.offered);
  }
  return `${HISTORY_MARK}, vom Server zusammengefasst: ${JSON.stringify(parts)}]`;
}

/**
 * The note under each question of `rows`, in order: null for the first
 * (nothing came before), else the course of every row before it.
 */
export function historyNotes(rows: readonly unknown[]): (string | null)[] {
  const course: Course = { asked: [], shown: [], changed: [], offered: [] };
  const notes: (string | null)[] = [];
  for (const r of rows) {
    const row = (r ?? {}) as Record<string, unknown>;
    if (row.role === "user") {
      notes.push(course.asked.length > 0 ? noteText(course) : null);
      const words = questionOnly(contentText(row.parts ?? row.content)).trim();
      if (words) {
        course.asked.push(words.slice(0, QUOTE_CHARS));
      }
    } else if (row.role === "assistant") {
      for (const call of callsOf(row)) {
        note(course, call);
      }
    }
  }
  return notes;
}

/** Folded for comparing questions: case, punctuation and spacing gone. */
function folded(q: string): string {
  return q
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** `offered` without the questions already asked or offered before. */
export function freshQuestions(
  offered: readonly string[],
  before: readonly string[]
): string[] {
  const seen = new Set(before.map(folded));
  return offered.filter((q) => !seen.has(folded(q)));
}
