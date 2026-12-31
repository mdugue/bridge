/**
 * The Stadtansicht as the agent bridge sees it (ADR 0064): its name, the
 * actions it offers, how they read their words, and the name of the
 * stand-ins' list. The page's `city-view.tsx` and the server's check of a
 * `bediene` step (`ask-surface.ts`) share it, so both read a step alike.
 * Free of the DOM and of three.js.
 */
import { RENDER_STYLES } from "./render-style";
import type { RenderStyle } from "./render-style";
import { timeProblem } from "./scene-clock";
import type { TimeChange } from "./scene-clock";
import { foldName } from "./stadtwissen";

/** The Stadtansicht's accessible name: how a step names it. */
export const CITY_VIEW_LABEL = "Stadtansicht";
/** The name of the stand-ins' list: what is in the picture. */
export const IN_VIEW_LABEL = "Im Bild";

/** What the Stadtansicht lets an agent do, in the bridge's words. */
export const CITY_VIEW_ACTIONS = [
  "setTime",
  "setStyle",
  "setLayer",
  "setLayers",
  "setMode",
  "select",
  "show",
] as const;

/** The Stadtansicht's ways of seeing: on foot, flying, the drawing. */
export const CITY_VIEW_MODES = ["walk", "fly", "model"] as const;
export type CityViewMode = (typeof CITY_VIEW_MODES)[number];

const MODE_WORDS: Record<string, CityViewMode> = {
  walk: "walk",
  gehen: "walk",
  zu_fuss: "walk",
  fly: "fly",
  fliegen: "fly",
  model: "model",
  modell: "model",
  plan: "model",
};

/** A mode named by its id or its German word; null for none. */
export function modeOf(text: unknown): CityViewMode | null {
  if (typeof text !== "string") {
    return null;
  }
  return MODE_WORDS[foldName(text).replaceAll(" ", "_")] ?? null;
}

/** A picture style named by its id or its label, case and accents aside;
 *  null for none. */
export function styleOf(text: unknown): RenderStyle | null {
  if (typeof text !== "string") {
    return null;
  }
  const want = foldName(text);
  return (
    RENDER_STYLES.find(
      (s) => foldName(s.id) === want || foldName(s.label) === want
    )?.id ?? null
  );
}

const pad = (h: string | undefined) => (h ?? "").padStart(2, "0");

const CLOCK = /^(?<h>\d{1,2}):(?<m>\d{2})(?:\s*uhr)?$/iu;
const DAY = /^(?<d>\d{4}-\d{2}-\d{2})$/u;
const BOTH = /^(?<d>\d{4}-\d{2}-\d{2})[ T](?<h>\d{1,2}):(?<m>\d{2})$/u;

/**
 * `setTime`'s words as a change of the scene's time: "20:15", "20:15 Uhr",
 * "2026-06-21" or "2026-06-21 20:15", in the city's clock. A string that
 * names the problem otherwise (`timeProblem`'s words, or the forms it
 * takes).
 */
export function parseCityTime(text: unknown): TimeChange | string {
  const forms =
    "Gib die Zeit als „20:15“, „2026-06-21“ oder „2026-06-21 20:15“ an.";
  if (typeof text !== "string") {
    return forms;
  }
  const t = text.trim();
  let change: TimeChange | null = null;
  const both = BOTH.exec(t)?.groups;
  const clock = CLOCK.exec(t)?.groups;
  const day = DAY.exec(t)?.groups;
  if (both) {
    change = { datum: both.d, uhrzeit: `${pad(both.h)}:${both.m}` };
  } else if (clock) {
    change = { uhrzeit: `${pad(clock.h)}:${clock.m}` };
  } else if (day) {
    change = { datum: day.d };
  }
  if (!change) {
    return forms;
  }
  return timeProblem(change) ?? change;
}
