/**
 * The page's controls as the server hears of them (ADR 0064): with each
 * question the card sends a short summary of what the agent bridge sees —
 * the Stadtansicht and the HUD's controls, each with its ref, name,
 * actions and value — and what the visitor changed since the last
 * question. The briefing hands both to the model; `bediene`'s steps are
 * checked against them and acknowledged at once, so the model writes on
 * while the card carries them out (ask-effects.ts). What the card refused
 * comes back with the next question, among the changes.
 */
import {
  CITY_VIEW_ACTIONS,
  CITY_VIEW_LABEL,
  modeOf,
  parseCityTime,
  styleOf,
} from "./city-view-model";
import { ownLightNote } from "./render-style";
import { foldName } from "./stadtwissen";

/** One control as the summary names it. */
export interface SurfaceControl {
  ref: string;
  component: string;
  label: string;
  actions: string[];
  value?: unknown;
  checked?: boolean;
  pressed?: boolean;
  min?: number;
  max?: number;
  /** its choices, as the bridge lists them */
  items?: { value: string; label: string }[];
}

/** One change the visitor (or the card, refusing a step) made since the
 *  last question. */
export interface SurfaceChange {
  label: string;
  key: string;
  value: unknown;
  previous?: unknown;
  /** keyboard, mouse, touch, browser-agent (the browser's own agent,
   *  WebMCP), or abgelehnt (a refused step) */
  source: string;
}

/** What the card sends of its controls with a question. */
export interface Surface {
  regler: SurfaceControl[];
  seither: SurfaceChange[];
}

/** The most controls and changes a summary carries, and its characters:
 *  `parseSurface` holds the whole summary to `chars`. */
export const SURFACE_LIMITS = {
  controls: 60,
  changes: 12,
  items: 24,
  chars: 6000,
  word: 120,
} as const;

const word = (v: unknown, max: number = SURFACE_LIMITS.word) =>
  typeof v === "string" && v.length > 0 ? v.slice(0, max) : undefined;
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;
const flag = (v: unknown) => (typeof v === "boolean" ? v : undefined);

/** A value as the summary keeps it: a word, a number, a yes/no, or a
 *  short list or record of them. */
function plain(v: unknown, depth = 0): unknown {
  if (typeof v === "string") {
    return v.slice(0, SURFACE_LIMITS.word);
  }
  if (typeof v === "number" || typeof v === "boolean" || v === null) {
    return v;
  }
  if (depth > 1) {
    return undefined;
  }
  if (Array.isArray(v)) {
    return v.slice(0, SURFACE_LIMITS.items).map((x) => plain(x, depth + 1));
  }
  if (typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .slice(0, SURFACE_LIMITS.items)
        .map(([k, x]) => [k.slice(0, 40), plain(x, depth + 1)])
    );
  }
  return undefined;
}

function controlOf(raw: unknown): SurfaceControl | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const ref = word(r.ref, 40);
  const label = word(r.label);
  const component = word(r.component, 40);
  if (!(ref && label && component && Array.isArray(r.actions))) {
    return null;
  }
  const items = Array.isArray(r.items)
    ? r.items.slice(0, SURFACE_LIMITS.items).flatMap((it: unknown) => {
        const i = it as Record<string, unknown> | null;
        const value = word(i?.value);
        return value ? [{ value, label: word(i?.label) ?? value }] : [];
      })
    : undefined;
  const out: SurfaceControl = {
    ref,
    label,
    component,
    actions: r.actions.flatMap((a) => word(a, 40) ?? []).slice(0, 12),
  };
  const extra = {
    value: plain(r.value),
    checked: flag(r.checked),
    pressed: flag(r.pressed),
    min: num(r.min),
    max: num(r.max),
    items: items && items.length > 0 ? items : undefined,
  };
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined) {
      (out as unknown as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

function changeOf(raw: unknown): SurfaceChange | null {
  const r = raw as Record<string, unknown> | null;
  const label = word(r?.label);
  const key = word(r?.key, 40);
  const source = word(r?.source, 40);
  if (!(r && label && key && source)) {
    return null;
  }
  return {
    label,
    key,
    value: plain(r.value),
    ...(r.previous === undefined ? {} : { previous: plain(r.previous) }),
    source,
  };
}

/**
 * The summary a request carries, checked: each control and change typed
 * and short, the most of each, and no more characters than the bound —
 * the controls after the Stadtansicht drop first. Null for none.
 */
export function parseSurface(raw: unknown): Surface | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  // the Stadtansicht first, wherever the page lists it: it is the last
  // to drop
  const parsed = (Array.isArray(r.regler) ? r.regler : []).flatMap(
    (c) => controlOf(c) ?? []
  );
  const regler = [
    ...parsed.filter((c) => namesCityView(c.label)),
    ...parsed.filter((c) => !namesCityView(c.label)),
  ].slice(0, SURFACE_LIMITS.controls);
  const seither = (Array.isArray(r.seither) ? r.seither : [])
    .slice(-SURFACE_LIMITS.changes)
    .flatMap((c) => changeOf(c) ?? []);
  const over = () =>
    JSON.stringify({ regler, seither }).length > SURFACE_LIMITS.chars;
  while (regler.length > 1 && over()) {
    regler.pop();
  }
  // then the oldest changes, then the last control
  while (seither.length > 0 && over()) {
    seither.shift();
  }
  while (regler.length > 0 && over()) {
    regler.pop();
  }
  return regler.length > 0 || seither.length > 0 ? { regler, seither } : null;
}

/**
 * The summaries a request carries, one per question in the
 * conversation's order (null where a question had none), each checked by
 * `parseSurface`: each stands under its own question, so an earlier
 * question reads as it first did and the prompt cache holds.
 */
export function parseSurfaces(
  raw: unknown,
  questions: number
): (Surface | null)[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: Math.max(questions, 0) }, (_, i) =>
    parseSurface(list[i])
  );
}

/** Where the summary stands under the question: the server's words, not
 *  the visitor's (`questionOnly` cuts it off with the briefing). */
export const SURFACE_MARK = "\n\n[Bedienung, vom Gerät des Besuchers";

/** The summary as it stands under the last question. */
export function surfaceText(s: Surface): string {
  return `${SURFACE_MARK}: ${JSON.stringify(s)}]`;
}

/** A step of `bediene`, as the model sends it and the bridge takes it. */
export interface OperateStep {
  ref: string;
  action: string;
  args?: readonly unknown[];
}

/** What the server knows of the city for a step: its layers. */
export interface OperateSite {
  layers: readonly { key: string; label: string }[];
}

/** The control a step names: by ref, or by its label's words. */
export function controlNamed(
  surface: Surface | null,
  ref: string
): SurfaceControl | null {
  const controls = surface?.regler ?? [];
  const byRef = controls.find((c) => c.ref === ref);
  if (byRef) {
    return byRef;
  }
  const want = foldName(ref);
  const exact = controls.filter((c) => foldName(c.label) === want);
  if (exact.length === 1) {
    return exact[0];
  }
  const words = want.split(" ").filter(Boolean);
  const some = controls.filter((c) => {
    const have = foldName(c.label).split(" ");
    return words.every((w) => have.includes(w));
  });
  return some.length === 1 ? some[0] : null;
}

/** Whether a step names the Stadtansicht. */
export function namesCityView(ref: string): boolean {
  return foldName(ref) === foldName(CITY_VIEW_LABEL);
}

/** A layer the city has, by its key or its label; null for none. */
export function layerOf(site: OperateSite, text: unknown): string | null {
  if (typeof text !== "string") {
    return null;
  }
  const want = foldName(text);
  return (
    site.layers.find(
      (d) => foldName(d.key) === want || foldName(d.label) === want
    )?.key ?? null
  );
}

/** What is wrong with a `setLayer` step's layer and switch. */
function layerProblem(
  site: OperateSite,
  a: unknown,
  b: unknown
): string | null {
  if (site.layers.length === 0) {
    return "Diese Stadt hat keine Datenebenen.";
  }
  if (!layerOf(site, a)) {
    return `Diese Ebene hat die Stadt nicht. Es gibt: ${site.layers.map((d) => d.key).join(", ")}.`;
  }
  return typeof b === "boolean"
    ? null
    : "setLayer nimmt die Ebene und true oder false.";
}

function cityViewProblem(
  step: OperateStep,
  site: OperateSite,
  surface: Surface | null
): string | null {
  const [a, b] = step.args ?? [];
  switch (step.action) {
    case "setTime": {
      const t = parseCityTime(a);
      return typeof t === "string" ? t : null;
    }
    case "setStyle": {
      return styleOf(a) ? null : "Diesen Bildstil gibt es nicht.";
    }
    case "setLayer": {
      return layerProblem(site, a, b);
    }
    case "setLayers": {
      return Array.isArray(a) && a.every((k) => layerOf(site, k))
        ? null
        : "setLayers nimmt eine Liste von Ebenen.";
    }
    case "setMode": {
      return modeOf(a) ? null : "setMode nimmt walk, fly oder model.";
    }
    case "select":
    case "show": {
      const view = surface?.regler.find((c) => namesCityView(c.label));
      const names = (view?.items ?? []).map((i) => foldName(i.label));
      return typeof a === "string" && names.includes(foldName(a))
        ? null
        : "Diesen Ort hat die Stadtansicht gerade nicht im Bild: nimm einen aus ihren items oder `zeige`.";
    }
    default: {
      return `Die ${CITY_VIEW_LABEL} kennt ${step.action} nicht: ${CITY_VIEW_ACTIONS.join(", ")}.`;
    }
  }
}

function itemProblem(c: SurfaceControl, a: unknown): string | null {
  if (!c.items) {
    return null;
  }
  const want = typeof a === "string" ? foldName(a) : String(a);
  const choices = Array.isArray(a) ? a : [a];
  const known = (v: unknown) =>
    c.items?.some(
      (i) =>
        i.value === v ||
        (typeof v === "string" && foldName(i.label) === foldName(v))
    );
  return choices.every(known) || c.items.some((i) => foldName(i.label) === want)
    ? null
    : `${c.label} hat diese Wahl nicht: ${c.items.map((i) => i.label).join(", ")}.`;
}

/** What is wrong with a number (or a list of numbers, a range's) for a
 *  control with bounds. */
function numberProblem(c: SurfaceControl, a: unknown): string | null {
  const low = c.min ?? Number.NEGATIVE_INFINITY;
  const high = c.max ?? Number.POSITIVE_INFINITY;
  const values = Array.isArray(a) ? a : [a];
  const fits = values.every(
    (v) => typeof v === "number" && v >= low && v <= high
  );
  return values.length > 0 && fits
    ? null
    : `${c.label} nimmt eine Zahl von ${c.min ?? "−∞"} bis ${c.max ?? "∞"}.`;
}

function controlProblem(c: SurfaceControl, step: OperateStep): string | null {
  if (!c.actions.includes(step.action)) {
    return `${c.label} kann ${step.action} nicht, nur: ${c.actions.join(", ") || "nichts"}.`;
  }
  const [a] = step.args ?? [];
  if (step.action === "setChecked" || step.action === "setPressed") {
    return typeof a === "boolean"
      ? null
      : `${step.action} nimmt true oder false.`;
  }
  if (step.action !== "setValue") {
    return null;
  }
  const numeric = !c.items && (c.min !== undefined || c.max !== undefined);
  if (numeric || typeof a === "number") {
    return numberProblem(c, a);
  }
  return itemProblem(c, a);
}

/**
 * What is wrong with one step, in words the model can act on; null for a
 * good one. The Stadtansicht's steps are checked by their own rules (a
 * real time, a known style, a layer of this city); any other control's
 * against the summary the card sent: it must be there, offer the action,
 * and take the value.
 */
export function stepProblem(
  step: OperateStep,
  site: OperateSite,
  surface: Surface | null
): string | null {
  if (namesCityView(step.ref)) {
    return cityViewProblem(step, site, surface);
  }
  const c = controlNamed(surface, step.ref);
  if (!c) {
    return `Einen Regler „${step.ref}“ gibt es gerade nicht. Die Regler stehen unter „regler“ im Abschnitt „[Bedienung …]“; die ${CITY_VIEW_LABEL} ist immer da.`;
  }
  // the Stadtansicht named by its ref reads its words by its own rules
  return namesCityView(c.label)
    ? cityViewProblem(step, site, surface)
    : controlProblem(c, step);
}

/**
 * `bediene`'s answer: refused, with the first step's problem, where any
 * step is wrong — nothing of it runs then; else ok, with what the card will
 * do, and why the picture will not follow the time where the style keeps
 * its own light.
 */
export function operateAnswer(
  ask: { schritte: readonly OperateStep[]; vorschau?: boolean },
  site: OperateSite,
  surface: Surface | null,
  style?: string
): Record<string, unknown> {
  for (const [i, step] of ask.schritte.entries()) {
    const problem = stepProblem(step, site, surface);
    if (problem) {
      return {
        ok: false,
        schritt: i,
        hinweis: `${problem} Kein Schritt lief.`,
      };
    }
  }
  // the Stadtansicht answers to its name and to its bridge ref alike
  const onCityView = (ref: string) =>
    namesCityView(ref) ||
    namesCityView(controlNamed(surface, ref)?.label ?? "");
  const styled = ask.schritte.find(
    (s) => onCityView(s.ref) && s.action === "setStyle"
  );
  const lightStyle = styled ? (styleOf(styled.args?.[0]) ?? style) : style;
  const timed = ask.schritte.some(
    (s) => onCityView(s.ref) && s.action === "setTime"
  );
  return {
    ok: true,
    ...(ask.vorschau
      ? {
          vorschau: true,
          hinweis:
            "Der Besucher sieht es zur Probe und wählt Übernehmen oder Zurück.",
        }
      : {}),
    ...(timed || styled ? ownLightNote(lightStyle) : {}),
  };
}
