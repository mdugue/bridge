/**
 * The fixed ways on from an answer of *Frag die Stadt* (Regie statt Chat,
 * C): chips that come from what the answer changed, not from the model,
 * and so always work — two other picture styles and „Stil wie vorher“ after a
 * style (after the paper model's, the drawing view too), „Ebene aus“ and the layer's Schauplatz after a layer, „Eine
 * Stunde später“ and „Zeit wie vorher“ after a time. Each is a list of
 * `bediene` steps on the Stadtansicht, or a question. Pure.
 */
import type { OperateStep } from "./ask-surface";
import {
  CITY_VIEW_LABEL,
  modeOf,
  parseCityTime,
  styleOf,
} from "./city-view-model";
import type { CityViewMode } from "./city-view-model";
import { RENDER_STYLES } from "./render-style";
import { foldName } from "./stadtwissen";

/** The Stadtansicht as it stood when the question was asked. */
export interface ViewBefore {
  layers?: readonly string[];
  mode?: string;
  style?: string;
  time?: string;
}

/** One fixed way on. */
export interface Way {
  label: string;
  /** what it does to the view, or (without) the question it asks */
  steps?: OperateStep[];
  question?: string;
}

/** The most ways an answer offers. */
const MOST = 4;

const step = (action: string, ...args: unknown[]): OperateStep => ({
  ref: CITY_VIEW_LABEL,
  action,
  args,
});

/** The Stadtansicht's own actions: whatever ref or label a step names it
 *  by, no other control has them. */
const VIEW_ACTIONS = new Set([
  "setStyle",
  "setTime",
  "setLayer",
  "setLayers",
  "setMode",
]);

/** The view steps of an answer's `bediene` calls the page carried out, in
 *  order: not a refused call, not a trial (`vorschau`, which has its own
 *  Übernehmen and Zurück). */
export function viewSteps(
  calls: readonly {
    input: Record<string, unknown>;
    name: string;
    output?: unknown;
  }[]
): OperateStep[] {
  return calls.flatMap((c) => {
    const ok = (c.output as { ok?: unknown } | undefined)?.ok === true;
    if (
      c.name !== "bediene" ||
      !ok ||
      c.input.vorschau === true ||
      !Array.isArray(c.input.schritte)
    ) {
      return [];
    }
    return (c.input.schritte as OperateStep[]).filter(
      (s) => typeof s?.action === "string" && VIEW_ACTIONS.has(s.action)
    );
  });
}

/** A time `setTime` takes an hour on, the day kept: none from 23:00 on
 *  (the day's end is as far as it goes) or for a date alone. */
export function hourLater(time: string): string | null {
  const change = parseCityTime(time);
  const clock = typeof change === "string" ? undefined : change.uhrzeit;
  if (!clock) {
    return null;
  }
  const [h, min] = clock.split(":");
  const next = Number(h) + 1;
  return next > 23 ? null : `${String(next).padStart(2, "0")}:${min}`;
}

function styleWays(
  style: string,
  mode: CityViewMode | null,
  before: ViewBefore | null
): Way[] {
  const was = before?.style;
  // the white paper city is half an architect's model: seen whole, in
  // parallel, it is one — in place of a second style, so a time or a layer
  // changed with it keeps its way
  const asModel = style === "paper" && mode !== "model";
  const others = RENDER_STYLES.filter(
    (s) => s.id !== style && s.id !== was
  ).slice(0, asModel ? 1 : 2);
  const back = RENDER_STYLES.find((s) => s.id === was);
  return [
    ...(asModel
      ? [{ label: "Als Modell ansehen", steps: [step("setMode", "model")] }]
      : []),
    ...others.map((s) => ({ label: s.label, steps: [step("setStyle", s.id)] })),
    ...(back && was !== style
      ? [{ label: "Stil wie vorher", steps: [step("setStyle", back.id)] }]
      : []),
  ];
}

function layerWays(layer: string): Way[] {
  return [
    {
      label: "Wo sieht man das gut?",
      question: `Wo sieht man die Ebene „${layer}“ hier gerade am besten? Zeig es mir.`,
    },
    { label: "Ebene aus", steps: [step("setLayer", layer, false)] },
  ];
}

function timeWays(time: string, before: ViewBefore | null): Way[] {
  const later = hourLater(time);
  const was = before?.time;
  return [
    ...(later
      ? [{ label: "Eine Stunde später", steps: [step("setTime", later)] }]
      : []),
    ...(was && was !== time
      ? [{ label: "Zeit wie vorher", steps: [step("setTime", was)] }]
      : []),
  ];
}

/**
 * The ways on from an answer that took `steps`, from the view `before`
 * it (the Stadtansicht's value when the question was asked). The last
 * change of each kind counts; none without a change.
 */
export function stateWays(
  steps: readonly OperateStep[],
  before: ViewBefore | null
): Way[] {
  let style: string | null = null;
  let layer: string | null = null;
  let mode = modeOf(before?.mode);
  let time: string | null = null;
  for (const s of steps) {
    const [a, b] = s.args ?? [];
    if (s.action === "setStyle" && typeof a === "string") {
      style = styleOf(a);
    } else if (s.action === "setMode") {
      mode = modeOf(a);
    } else if (s.action === "setLayer" && typeof a === "string" && b === true) {
      layer = a;
    } else if (s.action === "setTime" && typeof parseCityTime(a) !== "string") {
      time = a as string;
    }
  }
  const ways = [
    ...(style ? styleWays(style, mode, before) : []),
    ...(layer ? layerWays(layer) : []),
    ...(time ? timeWays(time, before) : []),
  ];
  return ways.slice(0, MOST);
}

/** `offered` without the questions already asked or offered before. */
export function freshQuestions(
  offered: readonly string[],
  before: readonly string[]
): string[] {
  const seen = new Set(before.map(foldName));
  return offered.filter((q) => !seen.has(foldName(q)));
}
