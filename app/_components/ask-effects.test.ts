import { expect, test } from "bun:test";
import type { UIMessage } from "@tanstack/ai-react";
import { lastAnswer, runShown, shownCalls } from "./ask-effects";
import type { AskScene } from "./ask-scene-tools";

const call = (id: string, name: string, input: unknown, output?: unknown) => ({
  type: "tool-call" as const,
  id,
  name,
  arguments: JSON.stringify(input),
  input,
  state: "input-complete" as const,
  ...(output === undefined ? {} : { output }),
});

const text = (content: string) => ({ type: "text" as const, content });

const question = {
  id: "q",
  role: "user",
  parts: [text("Wo ist die Frauenkirche?")],
} as UIMessage;

test("the card carries out what the server said ok to, once each, in order", () => {
  const messages = [
    question,
    {
      id: "a",
      role: "assistant",
      parts: [
        call("1", "suche_stadt", { anfrage: "x" }, { treffer: [] }),
        call("2", "bediene", { schritte: [] }, { ok: true }),
        call("3", "bediene", { schritte: [] }, { ok: false }),
        call("4", "zeige", { ziele: [{ name: "A", x: 1, y: 2 }] }),
        call("5", "zeige", { ziele: [] }, { ok: true }),
      ],
    },
  ] as UIMessage[];
  // a lookup is no view change, a refused one is not done, one not yet
  // answered waits
  expect(shownCalls(messages).map((c) => c.id)).toEqual(["q/2", "q/5"]);
});

test("a call's id counts within its answer: a later answer's same id is another call", () => {
  // some providers number an answer's calls afresh ("tool_0_zeige")
  const show = call("tool_0", "zeige", { ziele: [] }, { ok: true });
  const messages = [
    question,
    { id: "a", role: "assistant", parts: [show] },
    { ...question, id: "q2" },
    { id: "b", role: "assistant", parts: [show] },
  ] as UIMessage[];
  const ids = shownCalls(messages).map((c) => c.id);
  expect(new Set(ids).size).toBe(2);
});

test("a bediene call hands its steps to the bridge, as the model wrote them", () => {
  const ran: unknown[] = [];
  const steps = [
    { ref: "Stadtansicht", action: "setTime", args: ["20:00"] },
    { ref: "Bildstil", action: "setValue", args: [["comic"]] },
  ];
  runShown(
    {} as AskScene,
    {
      id: "b",
      name: "bediene",
      input: { schritte: steps },
      output: { ok: true },
    },
    (s) => {
      ran.push(s);
    }
  );
  expect(ran).toEqual([steps]);
});

test("an answer is read once its calls have results, chips after the text included", () => {
  const done = [
    question,
    {
      id: "a",
      role: "assistant",
      parts: [
        call("1", "suche_stadt", { anfrage: "x" }, { treffer: [] }),
        text("Sie steht am Neumarkt."),
        call("2", "vorschlaege", { fragen: ["Wer?"] }, { ok: true }),
      ],
    },
  ] as UIMessage[];
  expect(lastAnswer(done)).toBe("Sie steht am Neumarkt.");
  const waiting = [
    question,
    {
      id: "a",
      role: "assistant",
      parts: [text("Moment."), call("1", "was_ist_da", {})],
    },
  ] as UIMessage[];
  expect(lastAnswer(waiting)).toBe("");
  expect(lastAnswer([question])).toBe("");
});
