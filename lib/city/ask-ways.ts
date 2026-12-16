/**
 * The fixed ways on from an answer of *Frag die Stadt* (Regie statt Chat,
 * C): chips that come from what the answer changed, not from the model,
 * and so always work — two other picture styles and „Wie vorher“ after a
 * style, „Ebene aus“ and the layer's Schauplatz after a layer, „Eine
 * Stunde später“ and „Wie vorher“ after a time. Each is a list of
 * `bediene` steps on the Stadtansicht, or a question. Pure.
 */
import type { OperateStep } from "./ask-surface";
import { CITY_VIEW_LABEL } from "./city-view-model";
import { RENDER_STYLES } from "./render-style";

/** The Stadtansicht as it stood when the question was asked. */
export interface ViewBefore {
  layers?: readonly string[];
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

/** The view steps of an answer's `bediene` calls, in order. */
export function viewSteps(
  calls: readonly { input: Record<string, unknown>; name: string }[]
): OperateStep[] {
  return calls.flatMap((c) =>
    c.name === "bediene" && Array.isArray(c.input.schritte)
      ? (c.input.schritte as OperateStep[]).filter(
          (s) =>
            typeof s?.action === "string" &&
            (s.ref === CITY_VIEW_LABEL || s.ref === undefined)
        )
      : []
  );
}

/** „2026-06-21 20:15“ an hour on, the day kept (23:xx stays 23:59). */
export function hourLater(time: string): string | null {
  const m = /(?<h>\d{1,2}):(?<min>\d{2})\s*$/u.exec(time);
  if (!m?.groups) {
    return null;
  }
  const h = Number(m.groups.h) + 1;
  return h > 23 ? "23:59" : `${String(h).padStart(2, "0")}:${m.groups.min}`;
}

function styleWays(style: string, before: ViewBefore | null): Way[] {
  const was = before?.style;
  const others = RENDER_STYLES.filter(
    (s) => s.id !== style && s.id !== was
  ).slice(0, 2);
  const back = RENDER_STYLES.find((s) => s.id === was);
  return [
    ...others.map((s) => ({ label: s.label, steps: [step("setStyle", s.id)] })),
    ...(back && was !== style
      ? [{ label: "Wie vorher", steps: [step("setStyle", back.id)] }]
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
      ? [{ label: "Wie vorher", steps: [step("setTime", was)] }]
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
  let time: string | null = null;
  for (const s of steps) {
    const [a, b] = s.args ?? [];
    if (s.action === "setStyle" && typeof a === "string") {
      style =
        RENDER_STYLES.find((r) => r.id === a || r.label === a)?.id ?? null;
    } else if (s.action === "setLayer" && typeof a === "string" && b === true) {
      layer = a;
    } else if (s.action === "setTime" && typeof a === "string") {
      time = a;
    }
  }
  const ways = [
    ...(style ? styleWays(style, before) : []),
    ...(layer ? layerWays(layer) : []),
    ...(time ? timeWays(time, before) : []),
  ];
  return ways.slice(0, MOST);
}
