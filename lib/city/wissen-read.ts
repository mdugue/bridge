/**
 * What the key-free read route `GET /api/wissen` answers (ADR 0064): the
 * Stadtwissen the chat's tools read, for the palette's places and a
 * browser agent's tools — no model, no key, nothing kept. Pure: the route
 * binds it to the site's knowledge.
 */
import { factsOf, searchKnowledge } from "./ask-knowledge";
import type { Knowledge } from "./ask-knowledge";
import { belegeOf } from "./starter-evidence";
import type { Beleg } from "./starter-evidence";

/** How many landmarks the palette lists at most. */
export const WISSEN_LANDMARKS = 300;
/** The longest query and id the route reads. */
const MAX_TEXT = 120;

/** A landmark as the palette lists it. */
export interface WissenPlace {
  id: string;
  name: string;
  x: number;
  y: number;
  h: number;
  z?: number;
  /** The footprint's reach in metres, where the twin knows it. */
  r?: number;
  /** what the twin knows of it to answer a first question by
   *  (ask-starters.ts), where it knows any */
  belege?: Beleg[];
}

/** The answer to a read, with its status: 400 for a question it does not
 *  take, 404 for an id the twin lacks. */
export function wissenRead(
  k: Knowledge,
  params: URLSearchParams
): { status: number; body: unknown } {
  const text = (name: string) =>
    params.get(name)?.trim().slice(0, MAX_TEXT) ?? "";
  switch (params.get("was") ?? "") {
    case "wahrzeichen": {
      return {
        status: 200,
        body: [...k.landmarks]
          .sort((a, b) => b.links - a.links)
          .slice(0, WISSEN_LANDMARKS)
          .map((l): WissenPlace => {
            const r = k.landmarkRadius.get(l.id);
            return {
              id: l.id,
              name: l.name,
              x: Math.round(l.x),
              y: Math.round(l.y),
              h: Math.round(l.h),
              ...(l.z === undefined ? {} : { z: Math.round(l.z) }),
              ...(r === undefined ? {} : { r: Math.round(r) }),
              ...belegeOf(l.facts),
            };
          }),
      };
    }
    case "suche": {
      const q = text("q");
      return q
        ? { status: 200, body: searchKnowledge(k, q) }
        : { status: 400, body: { fehler: "q fehlt" } };
    }
    case "fakten": {
      const facts = factsOf(k, text("id"));
      return facts
        ? { status: 200, body: facts }
        : { status: 404, body: { fehler: "unbekannte id" } };
    }
    default: {
      return {
        status: 400,
        body: { fehler: "was = wahrzeichen, suche oder fakten" },
      };
    }
  }
}
