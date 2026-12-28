/**
 * What the card of *Frag die Stadt* (ADR 0056) does with an answer as it
 * streams in. Its view changes: the server acknowledges `zeige` and
 * `bediene` at once (lib/city/ask-shown.ts, ask-surface.ts), and the card
 * does
 * each when its result arrives — once per call, in the answer's order,
 * only where the server said ok — so the model never waits on the
 * browser for them. And its text, once finished, for reading aloud.
 */
import type { UIMessage } from "@tanstack/ai-react";
import { useEffect, useRef } from "react";
import { SHOWN_TOOLS } from "@/lib/city/ask-tools";
import type { OperateStep } from "@/lib/city/ask-surface";
import { showLayerStage, showPlaces } from "./ask-scene-tools";
import { layersSwitchedOn } from "@/lib/city/layer-stages";
import type { AskPlace, AskScene } from "./ask-scene-tools";

const SHOWN = new Set<string>(SHOWN_TOOLS.map((t) => t.name));

/** A shown call the server answered ok, as the card reads it. */
export interface ShownCall {
  /** the call's id within its answer: some providers number their calls
   *  afresh in each, so the question's id is part of it */
  id: string;
  input: Record<string, unknown>;
  name: string;
  /** the server's answer to it */
  output: Record<string, unknown>;
}

/** The shown calls of `messages` the server has answered ok, in order. */
export function shownCalls(messages: readonly UIMessage[]): ShownCall[] {
  const out: ShownCall[] = [];
  let question = "";
  for (const m of messages) {
    if (m.role === "user") {
      question = m.id;
    }
    if (m.role !== "assistant") {
      continue;
    }
    for (const p of m.parts) {
      const { output } = p as { output?: Record<string, unknown> };
      if (p.type === "tool-call" && SHOWN.has(p.name) && output?.ok === true) {
        out.push({
          id: `${question}/${p.id}`,
          input: (p.input ?? {}) as Record<string, unknown>,
          name: p.name,
          output,
        });
      }
    }
  }
  return out;
}

/** Runs a `bediene` call's steps through the page's agent bridge. */
export type Operate = (steps: readonly OperateStep[]) => void;

/** Carries one shown call out on the scene; `bediene` through `operate`. */
export function runShown(
  scene: AskScene,
  call: ShownCall,
  operate: Operate,
  /** whether the call's answer shows places of its own (a `zeige`,
   *  perhaps arriving later): a layer's stage then gives way */
  answerShows: () => boolean = () => false
): void {
  const a = call.input;
  switch (call.name) {
    case "zeige": {
      if (Array.isArray(a.ziele) && a.ziele.length > 0) {
        void showPlaces(
          scene,
          {
            ziele: a.ziele as AskPlace[],
            alle: a.alle as boolean | undefined,
            aus_der_luft: a.aus_der_luft as boolean | undefined,
            bild: a.bild,
          },
          Array.isArray(call.output.gezeigt)
            ? (call.output.gezeigt as string[])
            : undefined,
          true
        );
      }
      break;
    }
    case "bediene": {
      if (Array.isArray(a.schritte)) {
        const steps = a.schritte as OperateStep[];
        // a list of layers names those that stay on too: only one that
        // was off before counts as switched on
        // the first layer switched on: to where it is seen, if it is not
        // (one flight, not one per layer)
        const key = layersSwitchedOn(steps).find((k) => !scene.layerOn?.(k));
        operate(steps);
        if (key) {
          void showLayerStage(scene, key, answerShows);
        }
      }
      break;
    }
    default: {
      break;
    }
  }
}

/** The question a shown call answers (its id's first part). */
function questionOf(call: ShownCall): string {
  return call.id.slice(0, call.id.lastIndexOf("/"));
}

/** Carries out every shown call of the conversation once, as it arrives. */
export function useShownEffects(
  messages: readonly UIMessage[],
  scene: AskScene,
  operate: Operate
): void {
  const done = useRef(new Set<string>());
  // the questions whose answers show places (`zeige`) as far as known
  const showing = useRef(new Set<string>());
  useEffect(() => {
    const calls = shownCalls(messages);
    for (const call of calls) {
      if (call.name === "zeige") {
        showing.current.add(questionOf(call));
      }
    }
    for (const call of calls) {
      if (!done.current.has(call.id)) {
        done.current.add(call.id);
        const q = questionOf(call);
        runShown(scene, call, operate, () => showing.current.has(q));
      }
    }
  }, [messages, scene, operate]);
}

/**
 * The text of a finished answer: its assistant messages since the last
 * question — empty while a tool call of it still has no result (the
 * browser's `was_ist_da` ends the run at an interrupt, and the answer
 * comes after it). A call that closes the answer — the follow-ups, a
 * flight — stands after its text and does not hold it back.
 */
export function lastAnswer(messages: readonly UIMessage[]): string {
  if (messages.at(-1)?.role !== "assistant") {
    return "";
  }
  const texts: string[] = [];
  for (
    let i = messages.length - 1;
    i >= 0 && messages[i].role !== "user";
    i -= 1
  ) {
    const { parts } = messages[i];
    if (parts.some((p) => p.type === "tool-call" && p.output === undefined)) {
      return "";
    }
    texts.unshift(
      parts.map((p) => (p.type === "text" ? p.content : "")).join(" ")
    );
  }
  return texts.join(" ").trim();
}
