/**
 * The chips under an answer of *Frag die Stadt* (ADR 0056): the places
 * it showed (each a click away, all of them together), the reach it took
 * for "nearby" with a narrower and a wider one, and the follow-up
 * questions it offered (`vorschlaege`). Read from the answer's tool
 * calls, so nothing is kept beside the conversation.
 */
import { Button as PlainButton } from "@ui-sdk/react/button";
import type { UIMessage } from "@tanstack/ai-react";
import { MapPinIcon } from "lucide-react";
import { nearReach } from "@/lib/city/ask-knowledge";
import { ASK_LIMITS } from "@/lib/city/ask-city";
import { freshQuestions } from "@/lib/city/ask-history";
import type { OperateStep } from "@/lib/city/ask-surface";
import { NEAR_RADIUS } from "@/lib/city/ask-tools";
import { stateWays, viewSteps } from "@/lib/city/ask-ways";
import type { ViewBefore, Way } from "@/lib/city/ask-ways";
import { showPlaces } from "./ask-scene-tools";
import type { AskPlace, AskScene } from "./ask-scene-tools";

/** What an answer's chips offer. */
export interface AnswerChips {
  /** the follow-up questions, as the model wrote them */
  questions: string[];
  /** the places the last `zeige` named, the most important first */
  places: AskPlace[];
  /** that `zeige` stood on the street: so do the chips */
  onFoot: boolean;
  /** the last neighbourhood asked: its centre and reach (m) */
  near: { reach: number; x: number; y: number } | null;
  /** the answer's steps on the Stadtansicht, in order */
  steps: OperateStep[];
}

interface ToolCallPart {
  input?: unknown;
  name: string;
  output?: unknown;
  type: "tool-call";
}

/** The centre a neighbourhood search took: the one it was given, or —
 *  round the visitor — the one its result names. */
function nearCentre(call: ToolCallPart): { x: number; y: number } | null {
  const input = (call.input ?? {}) as Record<string, unknown>;
  if (typeof input.x === "number" && typeof input.y === "number") {
    return { x: input.x, y: input.y };
  }
  const mitte = (call.output as { mitte?: { x?: unknown; y?: unknown } })
    ?.mitte;
  return typeof mitte?.x === "number" && typeof mitte.y === "number"
    ? { x: mitte.x, y: mitte.y }
    : null;
}

/** A number, or undefined for anything else. */
function num(n: unknown): number | undefined {
  return typeof n === "number" ? n : undefined;
}

/** A place as a tool call's input holds it, checked. */
function placeOf(value: unknown): AskPlace | null {
  const v = value as Partial<AskPlace> | null;
  if (
    typeof v?.name !== "string" ||
    typeof v.x !== "number" ||
    typeof v.y !== "number"
  ) {
    return null;
  }
  return {
    name: v.name,
    x: v.x,
    y: v.y,
    z: num(v.z),
    h: num(v.h),
    r: num(v.r),
  };
}

/** The chips of an answer: of its messages' tool calls, in order. */
export function answerChips(answer: readonly UIMessage[]): AnswerChips {
  const out: AnswerChips = {
    questions: [],
    places: [],
    onFoot: false,
    near: null,
    steps: [],
  };
  const calls: ToolCallPart[] = answer.flatMap((m) =>
    m.parts.flatMap((p) => (p.type === "tool-call" ? [p] : []))
  );
  for (const call of calls) {
    const input = (call.input ?? {}) as Record<string, unknown>;
    if (call.name === "zeige" && Array.isArray(input.ziele)) {
      out.places = input.ziele
        .map(placeOf)
        .filter((p): p is AskPlace => p !== null);
      out.onFoot = input.aus_der_luft === false;
    } else if (call.name === "in_der_naehe") {
      const at = nearCentre(call);
      if (!at) {
        continue;
      }
      const radius =
        typeof input.radius === "number" ? input.radius : NEAR_RADIUS;
      out.near = {
        reach: nearReach(radius).buildings,
        x: Math.round(at.x),
        y: Math.round(at.y),
      };
    } else if (call.name === "vorschlaege" && Array.isArray(input.fragen)) {
      out.questions = input.fragen
        .filter((q): q is string => typeof q === "string" && q.trim() !== "")
        .filter((q, i, all) => all.indexOf(q) === i)
        .slice(0, 3);
    }
  }
  out.steps = viewSteps(
    calls.map((c) => ({
      name: c.name,
      input: (c.input ?? {}) as Record<string, unknown>,
      output: c.output,
    }))
  );
  return out;
}

/**
 * The chips of an answer as offered: its follow-ups without the ones
 * asked or offered before (`before`), and the fixed ways from what it
 * changed of the view as it stood (`view`).
 */
export function offeredChips(
  chips: AnswerChips,
  before: readonly string[],
  view: ViewBefore | null
): AnswerChips & { ways: Way[] } {
  return {
    ...chips,
    questions: freshQuestions(chips.questions, before).slice(0, 2),
    ways: stateWays(chips.steps, view),
  };
}

/** The narrower and the wider reach than `reach`, where there is one. */
export function reachSteps(reach: number): {
  narrower: number | null;
  wider: number | null;
} {
  const narrower = Math.round(reach / 2);
  const wider = Math.min(reach * 2, ASK_LIMITS.radius);
  return {
    narrower: narrower >= 10 && narrower < reach ? narrower : null,
    wider: wider > reach ? wider : null,
  };
}

/** The question a reach chip asks: the same, round the same centre —
 *  the camera has flown on since, so "here" would be elsewhere. */
export function reachQuestion(
  near: NonNullable<AnswerChips["near"]>,
  reach: number
): string {
  return `Dasselbe noch einmal um denselben Punkt (x ${near.x}, y ${near.y}), im Umkreis von ${reach} m.`;
}

const CHIP =
  "rounded-full border px-2.5 py-0.5 text-left text-[11px] hover:bg-accent disabled:opacity-50";

const PlaceRow = ({
  busy,
  street,
  places,
  scene,
}: {
  busy: boolean;
  /** the answer stood on the street: so do the chips */
  street: boolean;
  places: readonly AskPlace[];
  scene: AskScene;
}) => {
  // on foot when the answer stood on the street; not while an answer's
  // own glide may still be on its way
  const air = !street;
  return (
    <fieldset aria-label="Orte" className="flex flex-wrap gap-1">
      {places.map((p, i) => (
        <PlainButton
          className={`${CHIP} flex items-center gap-1`}
          disabled={busy}
          // reason: the places never reorder within an answer
          key={`${i}:${p.name}`}
          onClick={() => {
            void showPlaces(scene, { ziele: [p], aus_der_luft: air });
          }}
          title={`Zu ${p.name}`}
          type="button"
        >
          <MapPinIcon aria-hidden className="size-3" />
          {i + 1} {p.name}
        </PlainButton>
      ))}
      {places.length > 1 && (
        <PlainButton
          className={CHIP}
          disabled={busy}
          onClick={() => {
            void showPlaces(scene, { ziele: places, alle: true });
          }}
          title="Alle Orte in einer Ansicht (zu weit verstreut: den ersten)"
          type="button"
        >
          Alle zeigen
        </PlainButton>
      )}
    </fieldset>
  );
};

const ReachRow = ({
  ask,
  busy,
  near,
}: {
  ask: (question: string) => void;
  busy: boolean;
  near: NonNullable<AnswerChips["near"]>;
}) => {
  const steps = reachSteps(near.reach);
  const step = (reach: number | null, label: string) =>
    reach === null ? null : (
      <PlainButton
        className={CHIP}
        disabled={busy}
        onClick={() => ask(reachQuestion(near, reach))}
        type="button"
      >
        {label} ({reach} m)
      </PlainButton>
    );
  return (
    <fieldset
      aria-label="Umkreis"
      className="flex flex-wrap items-center gap-1"
    >
      <span className="text-[11px] text-muted-foreground">
        Umkreis {near.reach} m
      </span>
      {step(steps.narrower, "enger")}
      {step(steps.wider, "weiter")}
    </fieldset>
  );
};

const WayRow = ({
  ask,
  busy,
  operate,
  ways,
}: {
  ask: (question: string) => void;
  busy: boolean;
  operate: (steps: readonly OperateStep[]) => void;
  ways: readonly Way[];
}) => (
  <fieldset aria-label="Weiter" className="flex flex-wrap gap-1">
    {ways.map((w, i) => (
      <PlainButton
        className={`${CHIP} border-primary/40`}
        data-testid="ask-way"
        disabled={busy}
        // reason: an answer's ways never reorder
        key={`${i}:${w.label}`}
        onClick={() => {
          if (w.steps) {
            operate(w.steps);
          } else if (w.question) {
            ask(w.question);
          }
        }}
        type="button"
      >
        {w.label}
      </PlainButton>
    ))}
  </fieldset>
);

export const AnswerChipRows = ({
  ask,
  busy,
  chips,
  operate,
  places,
  scene,
}: {
  ask: (question: string) => void;
  /** an answer is on its way: no new question, no glide */
  busy: boolean;
  chips: AnswerChips & { ways: Way[] };
  /** carries a fixed way's steps out on the view */
  operate: (steps: readonly OperateStep[]) => void;
  /** what `zeige` showed of the answer's places (`placesShown`) */
  places: readonly AskPlace[];
  scene: AskScene;
}) => {
  const { near, questions, ways } = chips;
  if (
    places.length === 0 &&
    questions.length === 0 &&
    near === null &&
    ways.length === 0
  ) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5 pt-1" data-testid="ask-chips">
      {places.length > 0 && (
        <PlaceRow
          busy={busy}
          street={chips.onFoot}
          places={places}
          scene={scene}
        />
      )}
      {ways.length > 0 && (
        <WayRow ask={ask} busy={busy} operate={operate} ways={ways} />
      )}
      {near && <ReachRow ask={ask} busy={busy} near={near} />}
      {questions.length > 0 && (
        <fieldset aria-label="Weiterfragen" className="flex flex-wrap gap-1">
          {questions.map((q) => (
            <PlainButton
              className={CHIP}
              disabled={busy}
              key={q}
              onClick={() => ask(q)}
              type="button"
            >
              {q}
            </PlainButton>
          ))}
        </fieldset>
      )}
    </div>
  );
};
