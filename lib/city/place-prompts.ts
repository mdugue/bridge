/**
 * The first questions that stand at the city's landmarks themselves, on a
 * desktop while nothing is asked (ADR 0067): up to three of the
 * landmarks in view, near the picture's middle and apart from each other,
 * each with one question that only makes sense there. The question is
 * fixed per landmark (drawn by its name), so a still view never shuffles.
 */
import { withArticle } from "./ask-starters";
import type { StandInPoint } from "./stand-ins";

/** At most this many questions stand in the picture. */
export const PLACE_PROMPTS = 3;
/** A flag's width per character of its question, in canvas widths (12 px
 *  type on a canvas of about 1300 px), and its padding. */
const CHAR_U = 0.0055;
const PAD_U = 0.02;
/** How far apart in height two flags stand clear of each other (canvas
 *  heights): a flag is about 28 px high. */
const APART_V = 0.06;

/** Whether two flags' labels would touch: both centred on their points. */
function touches(a: PlacePrompt, b: PlacePrompt): boolean {
  const half = (p: PlacePrompt) => (p.question.length * CHAR_U + PAD_U) / 2;
  return (
    Math.abs(a.u - b.u) < half(a) + half(b) && Math.abs(a.v - b.v) < APART_V
  );
}

// questions the tools answer from the Stadtwissen and a change of view:
// who built it, what it is named after, how it looks from above
const TEMPLATES: readonly ((place: string) => string)[] = [
  (p) => `Wer hat ${withArticle(p, "nom")} gebaut?`,
  (p) => `Wonach ist ${withArticle(p, "nom")} benannt?`,
  (p) => `Zeig mir ${withArticle(p, "acc")} von oben.`,
];

/** One landmark's question, the same each time for the same name. */
export function placePrompt(name: string): string {
  let h = 0;
  for (const c of name) {
    h = (h * 31 + (c.codePointAt(0) ?? 0)) % 1_000_003;
  }
  return TEMPLATES[h % TEMPLATES.length](name);
}

export interface PlacePrompt {
  key: string;
  question: string;
  u: number;
  v: number;
}

/** The landmarks in view that carry a question, nearest the middle first. */
export function placePrompts(points: readonly StandInPoint[]): PlacePrompt[] {
  const out: PlacePrompt[] = [];
  const middleFirst = points
    .filter(
      (p) =>
        p.kind === "landmark" &&
        p.u > 0.1 &&
        p.u < 0.9 &&
        p.v > 0.1 &&
        p.v < 0.7
    )
    .toSorted((a, b) => Math.abs(a.u - 0.5) - Math.abs(b.u - 0.5));
  for (const p of middleFirst) {
    if (out.length >= PLACE_PROMPTS) {
      break;
    }
    const prompt = {
      key: p.key,
      question: placePrompt(p.label),
      u: p.u,
      v: p.v,
    };
    if (out.every((o) => !touches(o, prompt))) {
      out.push(prompt);
    }
  }
  return out;
}
