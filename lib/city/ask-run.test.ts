import {
  EventType,
  chatParamsFromRequestBody,
  convertMessagesToModelMessages,
  uiMessagesToWire,
} from "@tanstack/ai";
import type { UIMessage, ModelMessage, StreamChunk } from "@tanstack/ai";
import { describe, expect, test } from "bun:test";
import { fakeText } from "@tanstack/ai/testing";
import type { AskVisitor } from "./ask-city";
import { knowledgeOf } from "./ask-knowledge";
import type { AskPromptSite } from "./ask-prompt";
import {
  AnswerLoop,
  DEADLINE,
  ended,
  endsWhenAnswered,
  roundsSinceQuestion,
  runAsk,
  withStoppedCallsAnswered,
  scrubbed,
  requestBriefings,
  withBriefingEvent,
} from "./ask-run";
import { trafficOf } from "./ask-traffic";
import type { StadtwissenIndex, WissenTile } from "./stadtwissen";

const INDEX: StadtwissenIndex = {
  epsg: 25_833,
  site: "dresden",
  sources: {
    wikidata: { label: "Wikidata", credit: "CC0", licence: "CC0" },
  },
  tiles: [{ id: "t", file: "stadtwissen_t.json" }],
  landmarks: [
    {
      id: "Q157229",
      name: "Frauenkirche",
      tile: "t",
      x: 411_803.4,
      y: 5_656_354.6,
      z: 113.9,
      h: 94.2,
      links: 48,
      objects: ["a"],
      facts: {
        label: "Frauenkirche",
        description: "Kirche in Dresden",
        claims: { P84: [{ v: "George Bähr" }] },
        wiki: "Frauenkirche Dresden",
      },
    },
  ],
};
const TILE: WissenTile = {
  tile: "t",
  monuments: [],
  buildings: [
    {
      id: "a",
      name: "Frauenkirche",
      wd: "Q157229",
      x: 411_803,
      y: 5_656_355,
      z: 113.9,
    },
  ],
};
const SITE: AskPromptSite = {
  epsg: 25_833,
  label: "Dresden",
  layers: [
    { key: "tramLayer", label: "Bahnen", description: "Nach dem Fahrplan" },
  ],
};

type Chunk = { type: string } & Record<string, unknown>;

async function collect(stream: AsyncIterable<unknown>): Promise<Chunk[]> {
  const chunks: Chunk[] = [];
  for await (const c of stream) {
    chunks.push(c as Chunk);
  }
  return chunks;
}

/** Whether a request is offered `miss_entwurf`, and its prompt speaks of
 *  the design. */
const offered = async (
  visitor: AskVisitor | null,
  messages: ModelMessage[]
) => {
  const adapter = fakeText();
  let tools: string[] = [];
  let prompt = "";
  adapter.setResponses([
    ({ request }) => {
      tools = (request.tools ?? []).map((t: { name: string }) => t.name);
      prompt = JSON.stringify(request.systemPrompts);
      return { text: "Gut." };
    },
  ]);
  await collect(
    runAsk({
      adapter,
      knowledge: knowledgeOf(INDEX, [TILE]),
      messages,
      site: SITE,
      threadId: "t9",
      today: new Date(2027, 0, 1),
      visitor,
    })
  );
  const named = prompt.includes("Entwurf des Besuchers");
  expect(named).toBe(tools.includes("miss_entwurf"));
  return named;
};

describe("runAsk", () => {
  test("runs the Stadtwissen tools and acknowledges the view's: one request, no browser round trip", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      {
        toolCalls: [
          { name: "suche_stadt", input: { anfrage: "Frauenkirche" } },
        ],
      },
      ({ request }) => {
        // the search's result is in the conversation the model sees next
        const seen = JSON.stringify(request.messages);
        expect(seen).toContain("Q157229");
        return {
          text: "Die Frauenkirche steht am Neumarkt.",
          toolCalls: [
            {
              name: "zeige",
              input: {
                ziele: [
                  { name: "Frauenkirche", x: 411_803, y: 5_656_355, h: 94 },
                ],
              },
            },
            { name: "vorschlaege", input: { fragen: ["Wer baute sie?"] } },
          ],
        };
      },
      { text: "nie gefragt" },
    ]);
    const chunks = await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Wo ist die Frauenkirche?" }],
        site: SITE,
        threadId: "t1",
        today: new Date(2026, 9, 29),
      })
    );
    // the flight and the chips need no third turn
    expect(adapter.state.callCount).toBe(2);
    const results = chunks.filter((c) => c.type === "TOOL_CALL_RESULT");
    // every call answered on the server: none waits on the browser
    expect(results).toHaveLength(3);
    expect(JSON.stringify(results)).toContain("gezeigt");
  });

  test("a show the server refuses goes back to the model, which corrects it", async () => {
    const adapter = fakeText();
    const off = { ziele: [{ name: "Frauenkirche", x: 51, y: 13 }] };
    adapter.setResponses([
      {
        text: "Ich zeige sie dir.",
        toolCalls: [{ name: "zeige", input: off }],
      },
      ({ request }) => {
        expect(JSON.stringify(request.messages)).toContain("ausserhalb");
        return { text: "Jetzt." };
      },
      { text: "nie gefragt" },
    ]);
    await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Zeig mir die Frauenkirche" }],
        site: { ...SITE, holds: () => false },
        threadId: "t5",
        today: new Date(2026, 9, 29),
      })
    );
    expect(adapter.state.callCount).toBe(2);
  });

  test("an answer of chips and a flight without words goes on until it has its text", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      {
        toolCalls: [
          {
            name: "zeige",
            input: { ziele: [{ name: "Frauenkirche", x: 1, y: 2 }] },
          },
          { name: "vorschlaege", input: { fragen: ["Wer baute sie?"] } },
        ],
      },
      { text: "Das ist die Frauenkirche." },
      { text: "nie gefragt" },
    ]);
    await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Zeig mir die Frauenkirche" }],
        site: SITE,
        threadId: "t4",
        today: new Date(2026, 9, 29),
      })
    );
    expect(adapter.state.callCount).toBe(2);
  });

  test("words before a lookup are not the answer: a later turn of chips alone goes on", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      {
        text: "Ich schaue nach.",
        toolCalls: [
          { name: "suche_stadt", input: { anfrage: "Frauenkirche" } },
        ],
      },
      {
        toolCalls: [
          { name: "vorschlaege", input: { fragen: ["Wer baute sie?"] } },
        ],
      },
      { text: "George Bähr baute sie." },
    ]);
    await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Wer baute die Frauenkirche?" }],
        site: SITE,
        threadId: "t5",
        today: new Date(2026, 9, 29),
      })
    );
    expect(adapter.state.callCount).toBe(3);
  });

  test("where the visitor stands comes with the request: here needs no question to the browser", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      {
        toolCalls: [{ name: "in_der_naehe", input: { radius: 50 } }],
      },
      ({ request }) => {
        const seen = JSON.stringify(request.messages);
        // the pose, and the neighbourhood round it
        expect(seen).toContain("blick_grad");
        expect(seen).toContain("um_den_besucher");
        expect(seen).toContain("Frauenkirche");
        return { text: "Vor dir steht die Frauenkirche." };
      },
    ]);
    const chunks = await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Was steht hier?" }],
        site: SITE,
        threadId: "t6",
        today: new Date(2026, 9, 29),
        visitor: { x: 411_790, y: 5_656_340, blick_grad: 45 },
      })
    );
    expect(adapter.state.callCount).toBe(2);
    expect(chunks.map((c) => c.type)).not.toContain("RUN_ERROR");
  });

  test("the briefing under the question lets one turn answer, show and offer follow-ups", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      ({ request }) => {
        const seen = JSON.stringify(request.messages);
        // the pose and the landmark ahead with its facts, looked up before
        expect(seen).toContain("Vorab aus dem Stadtmodell");
        expect(seen).toContain("George Bähr");
        return {
          text: "Vor dir steht die Frauenkirche von George Bähr (Wikidata).",
          toolCalls: [
            {
              name: "zeige",
              input: {
                ziele: [{ name: "Frauenkirche", x: 411_803, y: 5_656_355 }],
              },
            },
            { name: "vorschlaege", input: { fragen: ["Wie hoch ist sie?"] } },
          ],
        };
      },
      { text: "nie gefragt" },
    ]);
    const chunks = await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Was ist das?" }],
        site: SITE,
        threadId: "t6b",
        today: new Date(2026, 9, 29),
        visitor: { x: 411_790, y: 5_656_200, blick_grad: 5 },
      })
    );
    expect(adapter.state.callCount).toBe(1);
    expect(chunks.map((c) => c.type)).not.toContain("RUN_ERROR");
  });

  test("was_ist_da waits on the browser", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      { toolCalls: [{ name: "was_ist_da", input: {} }] },
      { text: "nie gefragt" },
    ]);
    const chunks = await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Was ist das da vorne?" }],
        site: SITE,
        threadId: "t7",
        today: new Date(2026, 9, 29),
      })
    );
    expect(adapter.state.callCount).toBe(1);
    expect(chunks.map((c) => c.type)).not.toContain("TOOL_CALL_RESULT");
  });

  test("miss_entwurf is offered with a design loaded, or once it was called", async () => {
    const question: ModelMessage = {
      role: "user",
      content: "Wie hoch ist er?",
    };
    const called: ModelMessage[] = [
      question,
      {
        role: "assistant",
        content: null,
        toolCalls: [
          {
            id: "m",
            type: "function",
            function: { name: "miss_entwurf", arguments: '{"was":["masse"]}' },
          },
        ],
      },
      { role: "tool", toolCallId: "m", content: "{}" },
      { role: "user", content: "Und jetzt, ohne ihn?" },
    ];
    expect(await offered({ x: 1, y: 2 }, [question])).toBe(false);
    expect(await offered({ x: 1, y: 2, entwurf: 2 }, [question])).toBe(true);
    // the design gone since: the provider still needs the tool it called
    expect(await offered({ x: 1, y: 2 }, called)).toBe(true);
  });

  test("a fast model is asked not to think", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      ({ request }) => {
        expect(request.reasoning?.level).toBe("off");
        expect(request.reasoning?.summary).toBe(false);
        return { text: "Hallo." };
      },
    ]);
    await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Hallo" }],
        reasoning: "off",
        site: SITE,
        threadId: "t8",
        today: new Date(2026, 9, 29),
      })
    );
    expect(adapter.state.callCount).toBe(1);
  });

  test("an answer ends at its follow-ups, without a turn to acknowledge them", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      {
        text: "Die Frauenkirche.",
        toolCalls: [
          { name: "vorschlaege", input: { fragen: ["Wer baute sie?"] } },
        ],
      },
      { text: "nie gefragt" },
    ]);
    const loop = new AnswerLoop();
    const chunks = await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        loop,
        messages: [{ role: "user", content: "Was ist das?" }],
        site: SITE,
        threadId: "t3",
        today: new Date(2026, 9, 29),
      })
    );
    expect(adapter.state.callCount).toBe(1);
    expect(chunks.map((c) => c.type)).toContain("TOOL_CALL_RESULT");
    // and the end is no turn cap: the visitor sees no error
    async function* again() {
      yield* chunks as unknown as StreamChunk[];
    }
    const closed = await collect(
      ended(again(), new AbortController().signal, undefined, loop)
    );
    expect(closed.map((c) => c.type)).not.toContain("RUN_ERROR");
  });

  test("verkehr counts round the visitor at the scene's time, or the one asked", async () => {
    const traffic = trafficOf({
      site: "dresden",
      roads: [
        {
          attribution: "Zählung © Stadt",
          features: [
            {
              geometry: {
                coordinates: [
                  [411_800, 5_656_400],
                  [411_900, 5_656_400],
                ],
                type: "LineString",
              },
              properties: { n: "Uferstraße", t: 24_000 },
            },
          ],
        },
      ],
    });
    const adapter = fakeText();
    adapter.setResponses([
      {
        toolCalls: [
          {
            name: "verkehr",
            input: { datum: "", name: "", uhrzeit: "", was: "kfz" },
          },
        ],
      },
      {
        toolCalls: [
          { name: "verkehr", input: { was: "kfz", uhrzeit: "03:00" } },
        ],
      },
      {
        toolCalls: [
          { name: "verkehr", input: { was: "kfz", uhrzeit: "25:00" } },
        ],
      },
      { text: "Die Uferstraße." },
    ]);
    const chunks = await collect(
      runAsk({
        adapter,
        knowledge: { ...knowledgeOf(INDEX, [TILE]), traffic },
        messages: [{ role: "user", content: "Wie viel Verkehr ist hier?" }],
        site: SITE,
        threadId: "t-verkehr",
        today: new Date("2026-10-29T12:00:00Z"),
        visitor: { uhr: "2026-10-05T17:00", x: 411_803, y: 5_656_355 },
      })
    );
    const results = chunks
      .filter((c) => c.type === "TOOL_CALL_RESULT")
      .map((c) => String(c.content));
    expect(results[0]).toContain("Montag, 17:00 Uhr");
    expect(results[0]).toContain('"kfz_am_tag":24000');
    expect(results[0]).toContain('"umkreis_m":500');
    expect(results[1]).toContain("Montag, 03:00 Uhr");
    expect(results[2]).toContain("Diese Uhrzeit gibt es nicht.");
  });

  test("the fixed prompt and tools reach the model, whatever the request", async () => {
    const adapter = fakeText();
    adapter.setResponses([
      ({ request }) => {
        const tools = (request.tools ?? [])
          .map((t: { name: string }) => t.name)
          .sort((a, b) => a.localeCompare(b));
        expect(tools).toEqual(
          [
            "bediene",
            "fakten",
            "in_der_naehe",
            "miss",
            "quellen",
            "rangfolge",
            "suche_stadt",
            "verkehr",
            "vorschlaege",
            "was_ist_da",
            "zaehle",
            "zeige",
          ].sort((a, b) => a.localeCompare(b))
        );
        expect(JSON.stringify(request.systemPrompts)).toContain(
          "Stadtführer im digitalen Stadtmodell von Dresden"
        );
        return { text: "Hallo." };
      },
    ]);
    await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Hallo" }],
        site: SITE,
        threadId: "t2",
        today: new Date(2026, 9, 29),
      })
    );
    expect(adapter.state.callCount).toBe(1);
  });

  test("bediene is checked against the controls the card sent, which stand under the question", async () => {
    const surface = {
      regler: [
        {
          ref: "c1",
          component: "toggle-group",
          label: "Bildstil",
          actions: ["setValue"],
          items: [{ value: "comic", label: "Comic" }],
        },
      ],
      seither: [
        { label: "Tageszeit", key: "value", value: 1200, source: "mouse" },
      ],
    };
    const adapter = fakeText();
    adapter.setResponses([
      ({ request }) => {
        const seen = JSON.stringify(request.messages);
        expect(seen).toContain("[Bedienung");
        expect(seen).toContain("Tageszeit");
        return {
          toolCalls: [
            {
              name: "bediene",
              input: {
                schritte: [
                  {
                    ref: "Stadtansicht",
                    action: "setLayer",
                    args: ["Bahnen", true],
                  },
                  { ref: "Bildstil", action: "setValue", args: ["Aquarell"] },
                ],
              },
            },
            {
              name: "bediene",
              input: {
                schritte: [
                  { ref: "Bildstil", action: "setValue", args: ["comic"] },
                ],
              },
            },
          ],
        };
      },
      { text: "Erledigt." },
    ]);
    const chunks = await collect(
      runAsk({
        adapter,
        knowledge: knowledgeOf(INDEX, [TILE]),
        messages: [{ role: "user", content: "Mach es bunter" }],
        site: SITE,
        surfaces: [surface],
        threadId: "t7",
        today: new Date(2026, 9, 29),
      })
    );
    const results = chunks
      .filter((c) => c.type === "TOOL_CALL_RESULT")
      .map((c) => JSON.parse(String(c.content)) as { ok: boolean });
    expect(results.map((r) => r.ok)).toEqual([false, true]);
    expect(JSON.stringify(results[0])).toContain("Kein Schritt lief");
  });
});

describe("scrubbed", () => {
  const KEY = "sk-ant-api03-0123456789abcdef";
  async function* errors(): AsyncIterable<StreamChunk> {
    yield {
      type: EventType.RUN_STARTED,
      runId: "r",
      threadId: "t",
    };
    yield {
      type: EventType.RUN_ERROR,
      message: `invalid x-api-key ${KEY}`,
      code: "401",
      error: { message: KEY },
      rawEvent: { key: KEY },
    } as unknown as StreamChunk;
    throw new Error(`socket closed for ${KEY}`);
  }

  test("an error reaches the browser without the key or the provider's raw event", async () => {
    const out = await collect(scrubbed(errors(), KEY));
    const text = JSON.stringify(out);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("rawEvent");
    expect(out.map((c) => c.type)).toEqual([
      "RUN_STARTED",
      "RUN_ERROR",
      "RUN_ERROR",
    ]);
    expect(out[1].code).toBe("401");
  });
});

const turnCall = (id: string, name: string) => ({
  type: "tool-call" as const,
  id,
  name,
  arguments: "{}",
  state: "input-complete" as const,
});

test("an answer's turns count across resumed requests, not its calls", () => {
  const messages = [
    {
      id: "1",
      role: "user" as const,
      parts: [{ type: "text" as const, content: "Alt" }],
    },
    { id: "2", role: "assistant" as const, parts: [turnCall("o", "zeige")] },
    {
      id: "3",
      role: "user" as const,
      parts: [{ type: "text" as const, content: "Neu" }],
    },
    {
      id: "4",
      role: "assistant" as const,
      parts: [
        turnCall("a", "suche_stadt"),
        turnCall("b", "fakten"),
        {
          type: "tool-result" as const,
          toolCallId: "a",
          content: "{}",
          state: "complete" as const,
        },
        {
          type: "tool-result" as const,
          toolCallId: "b",
          content: "{}",
          state: "complete" as const,
        },
        { ...turnCall("c", "zeige"), output: { ok: true } },
      ],
    },
  ];
  // two parallel calls are one turn, the zeige after their results another
  expect(roundsSinceQuestion(messages as never)).toBe(2);
  expect(roundsSinceQuestion([])).toBe(0);
});

const asks = { role: "user" as const, content: "Wo ist die Frauenkirche?" };
const says = (content: string, ...names: string[]) => ({
  role: "assistant" as const,
  content,
  toolCalls: names.map((name, i) => ({
    id: `c${i}`,
    type: "function" as const,
    function: { name, arguments: "{}" },
  })),
});
const toolResult = (output: unknown) => ({
  role: "tool" as const,
  toolCallId: "c0",
  content: JSON.stringify(output),
});
const loopState = (messages: ModelMessage[]) => ({
  messages,
  iterationCount: 1,
  finishReason: null,
  toolCallCount: 1,
  lastTurnToolCallCount: 1,
});
const goesOn = (...messages: ModelMessage[]) =>
  endsWhenAnswered(loopState(messages));

describe("where an answer ends", () => {
  test("at a turn that only shows, once the answer has its text", () => {
    expect(
      goesOn(asks, says("Dort steht sie.", "zeige"), toolResult({ ok: true }))
    ).toBe(false);
    // chips and a flight without words are no answer
    expect(goesOn(asks, says("", "zeige"), toolResult({ ok: true }))).toBe(
      true
    );
    // a lookup's result wants the model's turn
    expect(goesOn(asks, says("Moment.", "suche_stadt"), toolResult({}))).toBe(
      true
    );
  });

  test("not at a show the server refused: the model hears it", () => {
    expect(
      goesOn(
        asks,
        says("Ich zeige sie dir.", "zeige"),
        toolResult({ ok: false, ausserhalb: true })
      )
    ).toBe(true);
  });
});

const EVENT_TYPES = new Map<string, EventType>(
  Object.values(EventType).map((v) => [v, v])
);
const eventType = (name: string): EventType => {
  const found = EVENT_TYPES.get(name);
  if (!found) {
    throw new Error(`unknown event type ${name}`);
  }
  return found;
};
const chunk = (type: string) =>
  ({
    type: eventType(type),
    timestamp: 0,
    toolCallId: "t1",
  }) as StreamChunk;
async function* of(...types: string[]) {
  for (const t of types) {
    yield chunk(t);
  }
}
const types = async (stream: AsyncIterable<StreamChunk>) => {
  const out: string[] = [];
  for await (const c of stream) {
    out.push(
      c.type === EventType.RUN_ERROR ? `RUN_ERROR:${c.message}` : c.type
    );
  }
  return out;
};
const finished = (finishReason: string) =>
  ({
    ...chunk("RUN_FINISHED"),
    metadata: { tanstack: { finishReason } },
  }) as StreamChunk;
async function* list(...chunks: StreamChunk[]) {
  yield* chunks;
}
/** The stream's events as `types` gives them, and the closing error's code. */
const ends = async (stream: AsyncIterable<StreamChunk>) => {
  const chunks: StreamChunk[] = [];
  for await (const c of stream) {
    chunks.push(c);
  }
  const last = chunks.at(-1);
  return {
    out: await types(list(...chunks)),
    code: last?.type === EventType.RUN_ERROR ? last.code : undefined,
  };
};
async function* interrupt() {
  yield chunk("TOOL_CALL_RESULT");
  yield {
    ...chunk("RUN_FINISHED"),
    outcome: { type: "interrupt", interrupts: [] },
    metadata: { tanstack: { finishReason: "tool_calls" } },
  } as StreamChunk;
}
async function* round() {
  yield chunk("RUN_STARTED");
  yield {
    ...chunk("RUN_FINISHED"),
    finishReason: "tool_calls",
  } as StreamChunk;
  yield chunk("TOOL_CALL_RESULT");
}
async function* whole() {
  yield chunk("RUN_STARTED");
  yield {
    ...chunk("RUN_FINISHED"),
    metadata: { tanstack: { finishReason: "stop" } },
  } as StreamChunk;
}

describe("an answer that stops says why", () => {
  test("a run the turn cap ends (chat()'s loopStopped)", async () => {
    for (const finishReason of ["tool_calls", "length"]) {
      const { out, code } = await ends(
        ended(
          list(chunk("TOOL_CALL_START"), chunk("TOOL_CALL_RESULT"), {
            ...chunk("RUN_FINISHED"),
            metadata: { tanstack: { finishReason, loopStopped: true } },
          } as StreamChunk),
          new AbortController().signal
        )
      );
      expect(out.at(-1)).toContain("zu viele Schritte");
      expect(code).toBe("too-many-steps");
    }
  });

  test("a stream that breaks off after a result says nothing more", async () => {
    const { code } = await ends(
      ended(
        of("RUN_STARTED", "TOOL_CALL_START", "TOOL_CALL_RESULT"),
        new AbortController().signal
      )
    );
    expect(code).toBeUndefined();
  });

  test("a loop its answer ended is no cut; one the cap ended before that is", async () => {
    // chat()'s mark on the run its loop strategy ended, whichever rule did
    const stopped = {
      ...chunk("RUN_FINISHED"),
      metadata: { tanstack: { finishReason: "tool_calls", loopStopped: true } },
    } as StreamChunk;
    const run = async (loop: AnswerLoop) =>
      await types(
        ended(
          list(chunk("TOOL_CALL_RESULT"), stopped),
          new AbortController().signal,
          undefined,
          loop
        )
      );
    const shown = [
      asks,
      says("Dort steht sie.", "zeige"),
      toolResult({ ok: true }),
    ];
    const done = new AnswerLoop(1);
    expect(done.strategy(loopState(shown))).toBe(false);
    const answered = await run(done);
    expect(answered.join(" ")).not.toContain("RUN_ERROR");
    // the cap falls on a lookup: the answer never came
    const looked = [asks, says("Moment.", "suche_stadt"), toolResult({})];
    const capped = new AnswerLoop(1);
    expect(capped.strategy(loopState(looked))).toBe(false);
    const cut = await run(capped);
    expect(cut.at(-1)).toContain("zu viele Schritte");
    // within its turns a lookup goes on
    expect(new AnswerLoop(4).strategy(loopState(looked))).toBe(true);
    // a refused show is mended while a turn is left; at the cap the
    // answer stands as it reads, without an error
    const off = [asks, says("Dort.", "zeige"), toolResult({ ok: false })];
    const mends = new AnswerLoop(4);
    expect(mends.strategy(loopState(off))).toBe(true);
    expect(mends.answered).toBe(false);
    const last = new AnswerLoop(1);
    expect(last.strategy(loopState(off))).toBe(false);
    expect(last.answered).toBe(true);
  });

  test("a turn that spends its output before a word is cut, not capped", async () => {
    const { out, code } = await ends(
      ended(
        list(chunk("TOOL_CALL_RESULT"), finished("length")),
        new AbortController().signal
      )
    );
    expect(out.at(-1)).toContain("abgeschnitten");
    expect(code).toBe("cut-short");
  });

  test("a filtered or failed answer says it broke off", async () => {
    const { out, code } = await ends(
      ended(list(finished("content_filter")), new AbortController().signal)
    );
    expect(out.at(-1)).toContain("brach die Antwort ab");
    expect(code).toBe("broke-off");
  });

  test("an answer the model's output cut mid-sentence says so", async () => {
    const { out, code } = await ends(
      ended(
        list(chunk("TEXT_MESSAGE_CONTENT"), finished("length")),
        new AbortController().signal
      )
    );
    expect(out.at(-1)).toContain("abgeschnitten");
    expect(code).toBe("cut-short");
  });

  test("a resumed scene tool's result needs no new words", async () => {
    const { out, code } = await ends(
      ended(
        list(chunk("TOOL_CALL_RESULT"), chunk("RUN_STARTED"), finished("stop")),
        new AbortController().signal
      )
    );
    expect(out.at(-1)).toBe("RUN_FINISHED");
    expect(code).toBeUndefined();
  });

  test("a provider's error after a result keeps its own words", async () => {
    const error = { ...chunk("RUN_ERROR"), message: "401 invalid x-api-key" };
    const { out, code } = await ends(
      ended(
        list(chunk("TOOL_CALL_RESULT"), error),
        new AbortController().signal
      )
    );
    expect(out.at(-1)).toBe("RUN_ERROR:401 invalid x-api-key");
    expect(code).toBeUndefined();
  });

  test("a scene tool's interrupt is not a stop", async () => {
    const { out, code } = await ends(
      ended(interrupt(), new AbortController().signal)
    );
    expect(out).toEqual(["TOOL_CALL_RESULT", "RUN_FINISHED"]);
    expect(code).toBeUndefined();
  });

  test("an answered run ends as it is", async () => {
    const { out, code } = await ends(
      ended(
        of("RUN_STARTED", "TEXT_MESSAGE_END", "RUN_FINISHED"),
        new AbortController().signal
      )
    );
    expect(out).toEqual(["RUN_STARTED", "TEXT_MESSAGE_END", "RUN_FINISHED"]);
    expect(code).toBeUndefined();
  });

  test("the deadline after a tool round is still the deadline", async () => {
    const c = new AbortController();
    c.abort(DEADLINE);
    const { out, code } = await ends(ended(round(), c.signal));
    expect(out.at(-1)).toBe("RUN_ERROR:Die Antwort dauerte zu lange.");
    expect(code).toBe("too-late");
  });

  test("a run that finished before the deadline stays whole", async () => {
    const c = new AbortController();
    c.abort(DEADLINE);
    const { out, code } = await ends(ended(whole(), c.signal));
    expect(out).toEqual(["RUN_STARTED", "RUN_FINISHED"]);
    expect(code).toBeUndefined();
  });

  test("the deadline's error replaces the abort's", async () => {
    const c = new AbortController();
    c.abort(DEADLINE);
    const { out, code } = await ends(
      ended(of("RUN_STARTED", "RUN_ERROR"), c.signal)
    );
    expect(out).toEqual([
      "RUN_STARTED",
      "RUN_ERROR:Die Antwort dauerte zu lange.",
    ]);
    expect(code).toBe("too-late");
  });
});

/** The chunk types `ended` passes on from `chunks`. */
const stoppedCall = (id: string, output?: unknown) => ({
  type: "tool-call" as const,
  id,
  name: "was_ist_da",
  arguments: "{}",
  state: "input-complete" as const,
  ...(output === undefined ? {} : { output }),
});
const textPart = (content: string) => ({ type: "text" as const, content });

test("a stopped answer's tool call gets a stand-in result, the running answer's calls stay open", async () => {
  const ui = [
    { id: "1", role: "user" as const, parts: [textPart("Was ist das?")] },
    // stopped while was_ist_da waited: no output
    { id: "2", role: "assistant" as const, parts: [stoppedCall("s")] },
    { id: "3", role: "user" as const, parts: [textPart("Und das?")] },
    {
      id: "4",
      role: "assistant" as const,
      parts: [
        textPart("Moment."),
        stoppedCall("x", { gefunden: true }),
        stoppedCall("r"),
      ],
    },
  ] as UIMessage[];
  // the way the request reaches the route: the client's wire rows, read
  // back by the server
  const params = await chatParamsFromRequestBody({
    threadId: "t",
    runId: "r",
    messages: uiMessagesToWire(ui),
    tools: [],
    context: [],
    state: {},
    forwardedProps: {},
  });
  const model = convertMessagesToModelMessages(
    withStoppedCallsAnswered(params.messages)
  );
  // every call before the last question has its result right after its
  // answer, the stopped one a stand-in
  const answer = (id: string) =>
    model.find((m) => m.role === "tool" && m.toolCallId === id);
  expect(model.map((m) => m.role)).toEqual([
    "user",
    "assistant",
    "tool",
    "user",
    "assistant",
    "tool",
  ]);
  expect(model[2]?.toolCallId).toBe("s");
  expect(answer("s")?.content).toContain("Abgebrochen");
  // after the last question the open call stays: a resume answers it
  expect(answer("r")).toBeUndefined();
});

test("a stand-in keeps a stopped answer's thinking and segments together and mends cut-off arguments", async () => {
  const ui = [
    {
      id: "1",
      role: "user",
      parts: [{ type: "text", content: "Was ist das?" }],
    },
    {
      id: "2",
      role: "assistant",
      parts: [
        { type: "thinking", content: "hm" },
        { type: "text", content: "Ich schaue." },
        {
          type: "tool-call",
          id: "a",
          name: "suche_stadt",
          arguments: '{"anfrage":"x"}',
          state: "complete",
          output: { ok: true },
        },
        { type: "thinking", content: "weiter" },
        { type: "text", content: "Moment." },
        // stopped while its arguments still streamed
        {
          type: "tool-call",
          id: "s",
          name: "suche_stadt",
          arguments: '{"anfrage":"Fra',
          state: "input-streaming",
        },
      ],
    },
    { id: "3", role: "user", parts: [{ type: "text", content: "Und das?" }] },
  ] as UIMessage[];
  const params = await chatParamsFromRequestBody({
    threadId: "t",
    runId: "r",
    messages: uiMessagesToWire(ui),
    tools: [],
    context: [],
    state: {},
    forwardedProps: {},
  });
  const model = convertMessagesToModelMessages(
    withStoppedCallsAnswered(params.messages)
  );
  expect(model.map((m) => m.role)).toEqual([
    "user",
    "assistant",
    "tool",
    "tool",
    "user",
  ]);
  // one joined row: both segments, both thoughts, both calls
  expect(model[1]?.thinking).toHaveLength(2);
  expect(model[1]?.toolCalls?.map((c) => [c.id, c.function.arguments])).toEqual(
    [
      ["a", '{"anfrage":"x"}'],
      ["s", "{}"],
    ]
  );
  expect(model.slice(2, 4).map((m) => m.toolCallId)).toEqual(["a", "s"]);
});

const searchCall = (id: string, args: string) => ({
  id,
  type: "function" as const,
  function: { name: "suche_stadt", arguments: args },
});
const argumentsOf = (m: ModelMessage | undefined) =>
  m?.toolCalls?.map((c) => c.function.arguments);

test("cut-off arguments are mended in every row, answered or not", () => {
  const rows: ModelMessage[] = [
    { role: "user", content: "Wo?" },
    {
      role: "assistant",
      content: null,
      toolCalls: [
        searchCall("a", '{"anfrage":"Fra'),
        searchCall("b", "null"),
        searchCall("c", "[]"),
        searchCall("d", ""),
        searchCall("e", '{"anfrage":"x"}'),
      ],
    },
    // the output cap ended the run with a failed result for each
    ...["a", "b", "c", "d", "e"].map((id): ModelMessage => ({
      role: "tool",
      toolCallId: id,
      content: "{}",
    })),
    { role: "user", content: "Und?" },
    { role: "assistant", content: null, toolCalls: [searchCall("f", '{"anf')] },
  ];
  const out = withStoppedCallsAnswered(rows);
  expect(argumentsOf(out[1])).toEqual([
    "{}",
    "{}",
    "{}",
    "{}",
    '{"anfrage":"x"}',
  ]);
  // all answered: no stand-in, the rows as they were
  expect(out).toHaveLength(rows.length);
  // the running answer's too: a resume never finishes them
  expect(argumentsOf(out.at(-1))).toEqual(["{}"]);
});

const zeigeCall = (id: string) => ({
  id,
  type: "function" as const,
  function: { name: "zeige", arguments: "{}" },
});

test("a result counts only within its own answer", () => {
  const rows: ModelMessage[] = [
    { role: "user", content: "Zeig!" },
    // stopped: the provider numbers calls afresh in every answer
    { role: "assistant", content: null, toolCalls: [zeigeCall("call_0")] },
    { role: "user", content: "Nochmal." },
    { role: "assistant", content: null, toolCalls: [zeigeCall("call_0")] },
    { role: "tool", toolCallId: "call_0", content: "{}" },
    { role: "user", content: "Danke." },
  ];
  const out = withStoppedCallsAnswered(rows);
  expect(out.map((m) => m.role)).toEqual([
    "user",
    "assistant",
    "tool",
    "user",
    "assistant",
    "tool",
    "user",
  ]);
});

/**
 * A run that starts and finishes, nothing between.
 *
 * @yields {object} its start and its end
 */
async function* bareRun() {
  yield { type: EventType.RUN_STARTED, runId: "r", threadId: "t" };
  yield { type: EventType.RUN_FINISHED, runId: "r", threadId: "t" };
}

test("the briefing reaches the card as a custom event after the run's start, once", async () => {
  const chunks = await collect(
    withBriefingEvent(bareRun() as AsyncIterable<StreamChunk>, {
      frage: 0,
      vorab: { besucher: { x: 1 } },
    })
  );
  expect(chunks.map((c) => c.type)).toEqual([
    "RUN_STARTED",
    "CUSTOM",
    "RUN_FINISHED",
  ]);
  expect(chunks[1]).toMatchObject({
    name: "frag:vorab",
    value: { frage: 0, vorab: { besucher: { x: 1 } } },
  });
  const none = await collect(
    withBriefingEvent(bareRun() as AsyncIterable<StreamChunk>, null)
  );
  expect(none.map((c) => c.type)).not.toContain("CUSTOM");
});

test("a question the card holds a briefing for keeps it; only a new one gets a fresh one", () => {
  const run = {
    knowledge: knowledgeOf(INDEX, [TILE]),
    site: SITE,
    visitor: { x: 411_790, y: 5_656_200, blick_grad: 5 },
  };
  const two = [
    { role: "user" as const, content: "Was ist das?" },
    { role: "assistant" as const, content: "Die Frauenkirche." },
    { role: "user" as const, content: "Wer baute sie?" },
  ];
  // a new question: the earlier one's comes back, the new one is looked up
  const asked = requestBriefings({ ...run, messages: two }, [
    { voraus: { name: "x" } },
  ]);
  expect(asked.briefings[0]).toEqual({ voraus: { name: "x" } });
  expect(asked.fresh?.frage).toBe(1);
  expect(asked.briefings[1]).toBe(asked.fresh?.vorab ?? null);
  // a resumed request: both come back, nothing is looked up again, and a
  // card's junk is none
  const resumed = requestBriefings({ ...run, messages: two }, [
    "junk",
    { besucher: { x: 2 } },
  ]);
  expect(resumed.fresh).toBeNull();
  expect(resumed.briefings).toEqual([null, { besucher: { x: 2 } }]);
});
