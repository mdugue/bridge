/**
 * One answer turn of *Frag die Stadt* (ADR 0056): `answerTurn` runs a
 * request's checks in their order, then the agent loop over the fixed
 * prompt and tools, on whichever adapter the route binds (the visitor's
 * provider, or the scripted model). The route (`app/api/frag/route.ts`)
 * only binds the turn's dependencies (`TurnDeps`): the adapters, the
 * Stadtwissen, the secret, the clock and the log. The Stadtwissen tools
 * run here (the visitor's pose comes with the request), `zeige` and
 * `bediene` are acknowledged here — `bediene` checked against the
 * controls the card sent (ask-surface.ts) — and carried out by the card
 * from the stream (ask-effects.ts), and only `was_ist_da` and, where the
 * visitor has a design loaded, `miss_entwurf` are declared without a
 * body: the loop hands them to the browser and resumes with their result
 * on the next request. Most answers so take two model turns in one
 * request. Free of the file system, the environment and the providers,
 * so a test drives a whole turn with a scripted adapter
 * (`@tanstack/ai/testing`).
 */
import { historyNotes } from "./ask-history";
import {
  chat,
  chatParamsFromRequestBody,
  convertMessagesToModelMessages,
  EventType,
  maxIterations,
  toServerSentEventsResponse,
} from "@tanstack/ai";
import type {
  AgentLoopStrategy,
  AnyTextAdapter,
  ModelMessage,
  StreamChunk,
  UIMessage,
} from "@tanstack/ai";
import { scrubSecrets } from "@tanstack/ai/byok";
import {
  ASK_LIMITS,
  askReasoning,
  conversationProblem,
  lastQuestion,
  parseAskProps,
  plausibleKey,
} from "./ask-city";
import type { AskRequestProps, AskVisitor } from "./ask-city";
import type { Briefing, BriefingEventValue } from "./ask-briefing";
import {
  BRIEFING_EVENT,
  briefingFor,
  briefingText,
  parseBriefings,
  questionOnly,
  withoutNotes,
  withNotesOnQuestions,
} from "./ask-briefing";
import { ASK_FAILURES, askRefusalStatus } from "./ask-failure";
import type { AskFailureCode, AskRefusalCode } from "./ask-failure";
import {
  factsOf,
  nearKnowledge,
  nearReach,
  searchKnowledge,
  sourcesOf,
} from "./ask-knowledge";
import type { Knowledge } from "./ask-knowledge";
import { countIn, measure, rankIn } from "./ask-measure";
import type { CountArea } from "./ask-measure";
import { askSystemPrompt } from "./ask-prompt";
import type { AskPromptSite } from "./ask-prompt";
import { showAnswer } from "./ask-shown";
import { operateAnswer, parseSurfaces, surfaceText } from "./ask-surface";
import type { Surface } from "./ask-surface";
import { verifyAskToken } from "./ask-token";
import { trafficIn, trafficSources } from "./ask-traffic";
import { cityStamp, instantAt, wallClock } from "./city-clock";
import { timeProblem } from "./scene-clock";
import {
  countTool,
  designTool,
  COUNT_RADIUS,
  COUNT_RADIUS_MIN,
  factsTool,
  lookTool,
  measureTool,
  NEAR_RADIUS,
  nearTool,
  operateTool,
  RANK_SHOWN,
  rankTool,
  searchTool,
  SHOWN_TOOLS,
  showTool,
  sourcesTool,
  suggestTool,
  trafficTool,
} from "./ask-tools";
import type { DesignToolInput } from "./ask-tools";

/** The site as the tools read it. */
type ToolSite = Pick<AskPromptSite, "holds" | "layers">;

/** Where a count, a ranking or the traffic looks: the whole model, the
 *  point asked, or round the visitor — a string where that is not known
 *  yet. */
function countArea(
  ask: { ganze_stadt?: boolean; radius?: number; x?: number; y?: number },
  visitor: AskVisitor | null
): CountArea | string {
  if (ask.ganze_stadt) {
    return null;
  }
  if ((ask.x === undefined) !== (ask.y === undefined)) {
    return "Eine Mitte braucht x und y, nicht nur eins davon.";
  }
  const at = ask.x !== undefined && ask.y !== undefined ? ask : visitor;
  if (at?.x === undefined || at.y === undefined) {
    return "Wo der Besucher steht, ist nicht bekannt (die Szene lädt noch): nenne x und y oder ganze_stadt.";
  }
  const r = Math.min(
    Math.max(ask.radius ?? COUNT_RADIUS, COUNT_RADIUS_MIN),
    ASK_LIMITS.countRadius
  );
  return { x: at.x, y: at.y, r };
}

/** The counting tools (lib/city/ask-measure.ts), bound like the others. */
function countingTools(k: Knowledge, visitor: AskVisitor | null) {
  return [
    countTool.server((ask) => {
      const area = countArea(ask, visitor);
      return typeof area === "string"
        ? { fehler: area }
        : countIn(k, {
            kind: ask.was,
            area,
            filter: ask.filter,
            higherThan: ask.hoeher_als,
          });
    }),
    rankTool.server((ask) => {
      const area = countArea(ask, visitor);
      return typeof area === "string"
        ? { fehler: area }
        : rankIn(k, {
            kind: ask.was,
            measure: ask.nach,
            area,
            filter: ask.filter,
            count: ask.anzahl ?? RANK_SHOWN,
            reverse: ask.umgekehrt,
          });
    }),
    measureTool.server(({ von, nach }) => measure(k, von, nach, visitor)),
  ];
}

const filled = (text?: string) => (text?.trim() ? text : undefined);

/** `verkehr`, at the scene's time or the one asked; the real time while
 *  the scene has not said its own. */
function trafficNow(k: Knowledge, visitor: AskVisitor | null, today: Date) {
  return trafficTool.server((ask) => {
    // a model may fill what it does not mean with ""
    const datum = filled(ask.datum);
    const uhrzeit = filled(ask.uhrzeit);
    const name = filled(ask.name);
    const problem = datum || uhrzeit ? timeProblem({ datum, uhrzeit }) : null;
    if (problem) {
      return { fehler: problem };
    }
    const [day, time] =
      visitor?.uhr && wallClock(visitor.uhr) ? visitor.uhr.split("T") : [];
    const then = instantAt(today, {
      datum: datum ?? day,
      uhrzeit: uhrzeit ?? time,
    });
    // a name finds its street or line from anywhere: it needs no middle
    const found = countArea(ask, visitor);
    const area = typeof found === "string" && name ? null : found;
    if (typeof area === "string") {
      return { fehler: area };
    }
    return trafficIn(k, {
      kind: ask.was,
      area,
      at: wallClock(cityStamp(then)) ?? then,
      count: ask.anzahl ?? RANK_SHOWN,
      name,
      today,
    });
  });
}

/** The Stadtwissen tools, bound to one site's knowledge and
 *  the visitor's pose (null while the scene loads). */
export function knowledgeTools(
  k: Knowledge,
  visitor: AskVisitor | null = null,
  today: Date = new Date()
) {
  return [
    searchTool.server(({ anfrage }) => {
      const hits = searchKnowledge(k, anfrage);
      return hits.length > 0
        ? { treffer: hits }
        : { treffer: [], hinweis: "Nichts gefunden — anders schreiben?" };
    }),
    nearTool.server(({ x, y, radius }) => {
      const given = x !== undefined && y !== undefined;
      const at = given ? { x, y } : visitor;
      if (!at) {
        return {
          fehler:
            "Wo der Besucher steht, ist nicht bekannt (die Szene lädt noch): nenne x und y.",
        };
      }
      // the centre and reach said, so the answer can say what it took for near
      const reach = nearReach(radius ?? NEAR_RADIUS);
      return {
        mitte: { x: Math.round(at.x), y: Math.round(at.y) },
        ...(given ? {} : { um_den_besucher: true }),
        umkreis_m: reach.buildings,
        wahrzeichen_bis_m: reach.landmarks,
        treffer: nearKnowledge(k, at.x, at.y, reach.buildings),
      };
    }),
    factsTool.server(({ id }) => factsOf(k, id) ?? { fehler: "unbekannte id" }),
    ...countingTools(k, visitor),
    trafficNow(k, visitor, today),
    sourcesTool.server(() => ({
      quellen: [
        ...sourcesOf(k),
        ...(k.traffic ? trafficSources(k.traffic) : []),
      ],
    })),
    // the chips are the card's: the server only takes them in
    suggestTool.server(() => ({
      ok: true,
      hinweis:
        "Die Knöpfe stehen. Steht deine Antwort noch nicht als Text da, schreib sie jetzt.",
    })),
  ];
}

/** The view-changing tools, acknowledged at once: the card carries each
 *  out when its result reaches the stream (app/_components/ask-effects.ts).
 *  `bediene`'s steps are checked against the city's layers and the
 *  controls the card sent (`ask-surface.ts`). The same definitions for
 *  every request of a site, so the provider's prompt cache holds. */
function shownTools(
  site: ToolSite,
  visitor: AskVisitor | null = null,
  surface: Surface | null = null
) {
  return [
    // framed for the visitor's screen, as the card will frame it
    showTool.server((ask) =>
      showAnswer(ask, visitor?.seitenverhaeltnis, site.holds)
    ),
    operateTool.server((ask) =>
      operateAnswer(ask, site, surface, visitor?.stil)
    ),
  ];
}

/** The tools that need nothing back but an ok: a turn of only these
 *  ends the answer once it has its text. */
const DONE = new Set<string>([
  suggestTool.name,
  ...SHOWN_TOOLS.map((t) => t.name),
]);

/** Whether an assistant message carries words of an answer. */
function hasText(m: ModelMessage): boolean {
  const c = m.content;
  if (typeof c === "string") {
    return c.trim() !== "";
  }
  return (
    Array.isArray(c) &&
    c.some((p) => p.type === "text" && p.content.trim() !== "")
  );
}

/** Whether a tool's result, as the conversation carries it, says the
 *  server refused the call. */
function refused(result: unknown): boolean {
  if (typeof result !== "string") {
    return false;
  }
  try {
    return (JSON.parse(result) as { ok?: unknown } | null)?.ok === false;
  } catch {
    return false;
  }
}

/**
 * The answer ends at a turn that only shows (`zeige`, `vorschlaege`, the
 * scene's settings) once it has its text — written in that turn or after
 * the last lookup — without another model turn to acknowledge them. A
 * turn that shows but has written nothing yet goes on: chips and a
 * camera flight without words are no answer (GPT-6 tended to stop there).
 * So does a turn the server refused a call of (`ok: false`: a place off
 * the tiles, a time no clock has): the model hears it and corrects it.
 */
export const endsWhenAnswered: AgentLoopStrategy = (state) =>
  answerState(state.messages) !== "answered";

/** Where an answer stands after its last turn: `answered` (a turn that
 *  only shows, with its text), `refused` (the same, but the server
 *  refused a call of it: worth another turn, yet an answer the visitor
 *  can read) or `open`. */
function answerState(
  messages: readonly ModelMessage[]
): "answered" | "open" | "refused" {
  const asked = messages.findLastIndex((m) => m.role === "user");
  const answer = messages.slice(asked + 1);
  const turns = answer.filter((m) => m.role === "assistant");
  const last = turns.at(-1);
  const calls = last?.toolCalls ?? [];
  if (calls.length === 0 || !calls.every((c) => DONE.has(c.function.name))) {
    return "open";
  }
  const looked = turns.findLastIndex((t) =>
    (t.toolCalls ?? []).some((c) => !DONE.has(c.function.name))
  );
  if (!turns.slice(looked + 1).some(hasText)) {
    return "open";
  }
  const results = last ? answer.slice(answer.lastIndexOf(last) + 1) : [];
  return results.some((m) => m.role === "tool" && refused(m.content))
    ? "refused"
    : "answered";
}

/**
 * One answer's loop: `endsWhenAnswered` within the turns the request may
 * take, and which of the two ended it — chat() marks the run its strategy
 * stopped, not why, and `ended` must tell an answer that is done from one
 * the cap cut.
 */
export class AnswerLoop {
  /** the loop ended on an answer the visitor can read: complete, or at
   *  the cap with only a refused show left to mend */
  answered = false;
  private readonly turns: number;

  constructor(turns: number = ASK_LIMITS.iterations) {
    this.turns = Math.min(ASK_LIMITS.iterations, turns);
  }

  readonly strategy: AgentLoopStrategy = (state) => {
    const stands = answerState(state.messages);
    const more = maxIterations(this.turns)(state);
    this.answered = stands === "answered" || (stands === "refused" && !more);
    return stands !== "answered" && more;
  };
}

export interface AskRun {
  adapter: AnyTextAdapter;
  abortController?: AbortController;
  knowledge: Knowledge;
  /** the conversation as the client sent it */
  messages: Parameters<typeof chat>[0]["messages"];
  /** how hard the model thinks (`askReasoning`); the provider's default
   *  without */
  reasoning?: "low" | "off";
  /** the interrupted run a resume continues */
  parentRunId?: string;
  /** `was_ist_da`'s result, when the browser resumes an interrupted run */
  resume?: Parameters<typeof chat>[0]["resume"];
  /** the answer's loop — the model turns this request may still take —
   *  where the caller reads how it ended (`ended`); a whole answer's
   *  without */
  loop?: AnswerLoop;
  /** the client's run id: an interrupted run (a browser tool) resumes under it */
  runId?: string;
  site: AskPromptSite;
  threadId: string;
  today: Date;
  /** where the visitor stands, as the request's header said */
  visitor?: AskVisitor | null;
  /** answers `was_ist_da` on the server (the Prüfstand, which has no
   *  browser); without, the browser does */
  look?: () => Record<string, unknown>;
  /** the same for `miss_entwurf`: a body of known size measured */
  measureDesign?: (ask: DesignToolInput) => Record<string, unknown>;
  /** the answers are read aloud */
  voice?: boolean;
  /** the briefing under each question, in order, when the caller has
   *  them; without, the run looks one up for the last question */
  briefings?: readonly (Briefing | null)[];
  /** each question's page controls and the visitor's changes before it,
   *  as the card sent them (ask-surface.ts); the last one's checks
   *  `bediene` */
  surfaces?: (Surface | null)[];
}

/**
 * The model turns that asked for tools since the last question. Each
 * scene tool ends a request and the browser resumes with a new one, so
 * the per-request turn cap alone never bounds an answer; the client's
 * UI messages fold several turns into one, the conversion splits them.
 */
export function roundsSinceQuestion(
  messages: readonly (UIMessage | ModelMessage)[]
): number {
  // the whole conversation converts, as the run will convert it: one that
  // does not is refused here, not halfway through the answer
  const model = convertMessagesToModelMessages([...messages]);
  const question = model.findLastIndex((m) => m.role === "user");
  return model
    .slice(question + 1)
    .filter((m) => m.role === "assistant" && (m.toolCalls?.length ?? 0) > 0)
    .length;
}

/**
 * A stopped call's stand-in result. It names no cause (a stop, the
 * deadline or a dropped line end a run alike) and says `ok: false`, which
 * the trace shows as not done when a later snapshot brings it back to the
 * browser.
 */
const STOPPED_RESULT = JSON.stringify({
  abgebrochen: true,
  ok: false,
  hinweis: "Abgebrochen, bevor ein Ergebnis kam.",
});

/**
 * The conversation with an answer for every tool call an earlier answer
 * ended before its result came (the visitor stopped it while a scene
 * tool waited): a call with no result makes the providers refuse every
 * later request. The stand-in `tool` row goes right before the next
 * question, after every row of the ended answer, so nothing it carried
 * (its thinking, a segment that continues it) loses its place; a result
 * counts only within its own answer, as some providers number calls
 * afresh in each. Calls after the last question are the answer's own,
 * which a resume completes. Arguments cut off mid-stream (a stop, or the
 * output cap) become `{}` in every row, for no resume finishes them and
 * the OpenAI-shaped adapters pass them on unparsed. The route hands this
 * the AG-UI wire rows (an assistant row's `toolCalls`, a `tool` row per
 * result); a UI message passes as it came. Throws on a row too malformed
 * to read.
 */
export function withStoppedCallsAnswered<T extends UIMessage | ModelMessage>(
  messages: readonly T[]
): (T | ModelMessage)[] {
  const question = messages.findLastIndex((m) => m.role === "user");
  const out: (T | ModelMessage)[] = [];
  // the open calls of the answer since the last question row
  let open = new Set<string>();
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m.role === "user") {
      out.push(...[...open].map(stoppedResult));
      open = new Set();
    } else if (m.role === "tool" && "toolCallId" in m) {
      open.delete(String(m.toolCallId));
    }
    if (m.role === "assistant" && "toolCalls" in m) {
      // the running answer's calls are the resume's to answer; a call
      // without an id can be answered by none
      if (i < question) {
        for (const c of m.toolCalls ?? []) {
          if (typeof c.id === "string" && c.id !== "") {
            open.add(c.id);
          }
        }
      }
      out.push(withWholeArguments(m));
    } else {
      out.push(m);
    }
  }
  return out;
}

/**
 * The conversation without the answers that carry nothing: a refusal
 * reaches the chat as a stream with only its `RUN_ERROR`
 * (`codedRefusals`), and so does a run that failed before its first
 * word; the client keeps an assistant message with no parts for it and
 * sends it back as a row with no content, no calls and no thinking.
 * Providers refuse an empty assistant turn, and it would hold one of the
 * conversation's `ASK_LIMITS.messages`. A row right after a `reasoning`
 * row carries that thinking (the wire puts it before its anchor) and
 * stays.
 */
function withoutEmptyAnswers<T>(rows: readonly T[]): T[] {
  return rows.filter(
    (row, i) => !isEmptyAnswer(row) || isReasoningRow(rows[i - 1])
  );
}

/** Nothing: absent, null, an empty string or list. */
function isNothing(v: unknown): boolean {
  return (
    v === undefined ||
    v === null ||
    v === "" ||
    (Array.isArray(v) && v.length === 0)
  );
}

function isEmptyAnswer(row: unknown): boolean {
  if (typeof row !== "object" || row === null) {
    return false;
  }
  const { role, content, toolCalls, parts } = row as Record<string, unknown>;
  return (
    role === "assistant" &&
    isNothing(content) &&
    isNothing(toolCalls) &&
    isNothing(parts)
  );
}

function isReasoningRow(row: unknown): boolean {
  return (
    typeof row === "object" &&
    row !== null &&
    (row as { role?: unknown }).role === "reasoning"
  );
}

function stoppedResult(toolCallId: string): ModelMessage {
  return { role: "tool", toolCallId, content: STOPPED_RESULT };
}

/** The row with `{}` for arguments cut off before they were a JSON
 *  object; the same row when none were. */
function withWholeArguments<T extends ModelMessage>(m: T): T {
  let mended = false;
  const toolCalls = m.toolCalls?.map((c) => {
    if (isArgumentObject(c.function.arguments)) {
      return c;
    }
    mended = true;
    return { ...c, function: { ...c.function, arguments: "{}" } };
  });
  return mended ? { ...m, toolCalls } : m;
}

function isArgumentObject(text: string): boolean {
  try {
    const args: unknown = JSON.parse(text);
    return typeof args === "object" && args !== null && !Array.isArray(args);
  } catch {
    return false;
  }
}

/** What the server looks up for the run's last question before the
 *  model's first turn (`ask-briefing.ts`); null when it finds nothing. */
export function runBriefing(
  run: Pick<AskRun, "knowledge" | "messages" | "site" | "visitor">
): Briefing | null {
  return briefingFor(
    run.knowledge,
    questionOnly(lastQuestion(run.messages ?? [])),
    run.site.label,
    run.visitor ?? null
  );
}

/** How many questions a conversation's rows hold. */
function questionCount(rows: readonly unknown[]): number {
  return rows.filter((r) => (r as { role?: unknown } | null)?.role === "user")
    .length;
}

/** The briefing as a note under its question; none for an empty one
 *  (the server found nothing). */
const noteOf = (b: Briefing | null | undefined) =>
  b && Object.keys(b).length > 0 ? briefingText(b) : null;

/**
 * The conversation with each question's briefing under it. The card
 * sends back the briefings it was handed, so a resumed request, and the
 * next question's, read every earlier question as its answer read it.
 */
function briefed(run: AskRun): AskRun["messages"] {
  const rows = run.messages ?? [];
  const questions = questionCount(rows);
  const briefings =
    run.briefings ??
    Array.from({ length: questions }, (_, i) =>
      i === questions - 1 ? runBriefing(run) : null
    );
  const notes = briefings.map(noteOf);
  // each question's controls under it, as the card sent them back: an
  // earlier question reads as it first did
  for (const [i, surface] of (run.surfaces ?? []).entries()) {
    if (surface && i < questions) {
      notes[i] = (notes[i] ?? "") + surfaceText(surface);
    }
  }
  // the course so far under each question, from the rows before it
  for (const [i, course] of historyNotes(rows).entries()) {
    if (course) {
      notes[i] = (notes[i] ?? "") + course;
    }
  }
  return withNotesOnQuestions(rows, notes);
}

/**
 * The briefings of a request: the card's for every question it has one
 * for, and a fresh one for the last question when it has none yet (the
 * question is new). `fresh` is the one to hand the card.
 */
export function requestBriefings(
  run: Pick<AskRun, "knowledge" | "messages" | "site" | "visitor">,
  sent: unknown
): { briefings: (Briefing | null)[]; fresh: BriefingEventValue | null } {
  const rows = run.messages ?? [];
  const questions = questionCount(rows);
  const given = parseBriefings(sent, questions);
  const last = questions - 1;
  const known = given[last];
  const fresh =
    known || last < 0 ? null : { frage: last, vorab: runBriefing(run) ?? {} };
  return {
    briefings: Array.from({ length: questions }, (_, i) =>
      i === last ? (known ?? fresh?.vorab ?? null) : (given[i] ?? null)
    ),
    fresh,
  };
}

/**
 * The stream with the briefing as a custom event after its start, and the
 * questions of a snapshot as the visitor asked them.
 *
 * @yields {StreamChunk} every chunk of `stream`, and the briefing's event
 */
export async function* withBriefingEvent(
  stream: AsyncIterable<StreamChunk>,
  briefing: BriefingEventValue | null
): AsyncGenerator<StreamChunk> {
  let told = briefing === null;
  for await (const chunk of stream) {
    yield chunk.type === EventType.MESSAGES_SNAPSHOT
      ? { ...chunk, messages: withoutNotes(chunk.messages) }
      : chunk;
    if (!told && chunk.type === EventType.RUN_STARTED) {
      told = true;
      yield {
        type: EventType.CUSTOM,
        name: BRIEFING_EVENT,
        value: briefing,
        timestamp: Date.now(),
      };
    }
  }
}

/** Whether a conversation's rows hold a call of `miss_entwurf`: the
 *  provider then needs the tool declared, whatever is loaded now. */
function calledDesign(rows: readonly unknown[]): boolean {
  return rows.some((row) => {
    const { toolCalls, parts } = (row ?? {}) as {
      toolCalls?: readonly { function?: { name?: unknown } }[];
      parts?: readonly { name?: unknown }[];
    };
    return (
      (toolCalls ?? []).some((c) => c.function?.name === designTool.name) ||
      (parts ?? []).some((p) => p.name === designTool.name)
    );
  });
}

/** The tools answered where the visitor is: by the browser, or by what the
 *  Prüfstand gives for it. `miss_entwurf` only with a design. */
function visitorTools(run: AskRun, design: boolean) {
  const look = run.look ? lookTool.server(run.look) : lookTool;
  const measured = run.measureDesign
    ? designTool.server(run.measureDesign)
    : designTool;
  return design ? [look, measured] : [look];
}

/** The answer as a stream of AG-UI events, for an SSE response. */
export function runAsk(run: AskRun) {
  const design =
    run.visitor?.entwurf !== undefined || calledDesign(run.messages ?? []);
  return chat({
    adapter: run.adapter,
    messages: briefed(run),
    threadId: run.threadId,
    ...(run.runId ? { runId: run.runId } : {}),
    ...(run.resume ? { resume: run.resume } : {}),
    ...(run.parentRunId ? { parentRunId: run.parentRunId } : {}),
    systemPrompts: [
      askSystemPrompt(run.site, run.today, { voice: run.voice, design }),
    ],
    tools: [
      ...knowledgeTools(run.knowledge, run.visitor ?? null, run.today),
      ...shownTools(
        run.site,
        run.visitor ?? null,
        run.surfaces?.at(-1) ?? null
      ),
      ...visitorTools(run, design),
    ],
    agentLoopStrategy: (run.loop ?? new AnswerLoop()).strategy,
    // no thinking summary streamed: the card shows the steps, not thoughts
    ...(run.reasoning
      ? { reasoning: { level: run.reasoning, summary: false } }
      : {}),
    // the prompt and the tools are the same for every request of a site
    // (and for every one with a design loaded):
    // the provider's cache holds them (Anthropic's cache_control, OpenAI's
    // automatic prefix cache), the conversation's thread is the key
    promptCache: "short",
    ...(run.abortController ? { abortController: run.abortController } : {}),
  });
}

/**
 * An error as the browser gets it: its message and code, scrubbed of the
 * key — not the provider's raw event or error object, which may quote the
 * request.
 */
function errorChunk(message: string, key: string, code?: unknown): StreamChunk {
  return runError(
    scrubSecrets(message, [key]),
    typeof code === "string" ? code : undefined
  );
}

function runError(message: string, code?: string): StreamChunk {
  return {
    type: EventType.RUN_ERROR,
    timestamp: Date.now(),
    message,
    ...(code ? { code } : {}),
  };
}

/** The reason the route aborts a run that nears the host's limit. */
export const DEADLINE = "deadline";

/**
 * The stream, closed by an error the visitor sees where it would stop
 * without one: at the deadline, at the turn cap (the run ends on a tool's
 * result, or on a tool round's RUN_FINISHED, before the model's turn on
 * it), or when the model's output ran out mid-answer. A run that ends on
 * its own, waits for a scene tool, or already sent an error is left as
 * it is: an answer without words is not told from one that said enough
 * before its last tool.
 *
 * @yields {StreamChunk} every chunk of `stream`, then the closing error if any
 */
export async function* ended(
  stream: AsyncIterable<StreamChunk>,
  signal: AbortSignal,
  onEnd: () => void = () => {
    // no hook given: nothing to tell when the stream is done
  },
  loop?: AnswerLoop
): AsyncIterable<StreamChunk> {
  let last: StreamChunk | undefined;
  try {
    for await (const chunk of stream) {
      // the abort's own error would say less than the deadline's
      if (signal.reason === DEADLINE && chunk.type === EventType.RUN_ERROR) {
        continue;
      }
      last = chunk;
      yield chunk;
    }
  } finally {
    onEnd();
  }
  // a loop its answer ended (`endsWhenAnswered`) was not cut short
  const end = loop?.answered ? "stop" : runEnd(last);
  const why = stopText(end, signal.reason === DEADLINE);
  if (why) {
    yield runError(ASK_FAILURES[why].text, why);
  }
}

/**
 * How the stream's last chunk leaves the run: `stop` (the model chose to
 * end), `waits` (a scene tool waits for the browser), `cut` (between a
 * tool's result and the model's turn on it: the turn cap), `length` (the
 * model's output ran out mid-answer), `refused` (a content filter, or
 * on OpenRouter a provider's failure mid-answer) or `other` (an error
 * already said why, or nothing came).
 */
type RunEnd = "stop" | "waits" | "cut" | "length" | "refused" | "other";

/** Why a run stopped, where the stream would not say it: its code. */
function stopText(end: RunEnd, late: boolean): AskFailureCode | null {
  switch (end) {
    case "stop":
    case "waits": {
      return null;
    }
    case "cut": {
      return late ? "too-late" : "too-many-steps";
    }
    case "length": {
      return late ? "too-late" : "cut-short";
    }
    case "refused": {
      // a refusal, or (OpenRouter) a provider's failure mid-answer
      return "broke-off";
    }
    case "other": {
      // an error already said why, or nothing came
      return late ? "too-late" : null;
    }
    default: {
      const unknown: never = end;
      throw new Error(`unknown run end: ${String(unknown)}`);
    }
  }
}

function runEnd(last: StreamChunk | undefined): RunEnd {
  if (last?.type !== EventType.RUN_FINISHED) {
    return "other";
  }
  const c = last as {
    metadata?: { tanstack?: { finishReason?: unknown; loopStopped?: unknown } };
    outcome?: { type?: unknown };
  };
  if (c.outcome?.type === "interrupt") {
    return "waits";
  }
  // chat() marks the run its loop strategy (the turn cap) ended
  if (c.metadata?.tanstack?.loopStopped === true) {
    return "cut";
  }
  const reason = c.metadata?.tanstack?.finishReason;
  if (reason === "length") {
    return "length";
  }
  return reason === "content_filter" ? "refused" : "stop";
}

/**
 * The stream with the key taken out of any error, thrown or sent.
 *
 * @yields {StreamChunk} every chunk of `stream`, errors scrubbed
 */
export async function* scrubbed(
  stream: AsyncIterable<StreamChunk>,
  key: string
): AsyncIterable<StreamChunk> {
  try {
    for await (const chunk of stream) {
      if (chunk.type === EventType.RUN_ERROR) {
        // a text only by its type: an adapter may send anything
        const message: unknown = chunk.message;
        yield errorChunk(String(message), key, chunk.code);
      } else {
        yield chunk;
      }
    }
  } catch (error) {
    yield errorChunk(
      error instanceof Error ? error.message : "Die Antwort brach ab.",
      key
    );
  }
}

// --- the turn -------------------------------------------------------------------
// The parts above stay exported for ask-run.test.ts only (an internal
// seam): every caller runs a turn through `answerTurn`.

/** What a turn needs from its host; the route binds each one. */
export interface TurnDeps {
  /** the model for a request that passed every check */
  adapterFor: (props: AskRequestProps, key: string) => AnyTextAdapter;
  /** a site's prompt facts and Stadtwissen; null where none was built */
  knowledgeFor: (
    siteId: string
  ) => Promise<{ site: AskPromptSite; knowledge: Knowledge } | null>;
  /** FRAG_SECRET; undefined where unset */
  secret: string | undefined;
  /** a production server: without a secret, no relay */
  production: boolean;
  /** the scripted model answers: no key, no token check */
  scripted: boolean;
  /** ms since the epoch: the token's clock and today's date */
  now: () => number;
  /** when the run is aborted with DEADLINE, from the request's start */
  deadlineMs: number;
  /** one line per refusal: `[frag] <status> <code>` */
  log: (line: string) => void;
}

/** What a key check and a refusal need from the host: the Prüfstand's
 *  route binds these too (app/api/frag/pruefen/route.ts). */
export type KeyGate = Pick<
  TurnDeps,
  "log" | "now" | "production" | "scripted" | "secret"
>;

/**
 * A refused request: its status and words from the table, its code in
 * the body and the log. A detail the code does not say (which prop, which
 * cap) goes into the log line only, scrubbed of the key — never the key,
 * the token or the conversation.
 */
export function refuse(
  deps: KeyGate,
  code: AskRefusalCode,
  key: string,
  detail = ""
): Response {
  const status = askRefusalStatus(code);
  const why = detail ? ` ${key ? scrubSecrets(detail, [key]) : detail}` : "";
  deps.log(`[frag] ${status} ${code}${why}`);
  return Response.json(
    { code, message: ASK_FAILURES[code].text },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * The history the run sends (a stand-in for every stopped call) and the
 * model turns the answer has left; null for rows that do not read or
 * convert (the request's shape is checked only loosely before).
 */
function answerHistory(rows: Parameters<typeof withStoppedCallsAnswered>[0]): {
  messages: ReturnType<typeof withStoppedCallsAnswered>;
  turns: number;
} | null {
  try {
    const messages = withStoppedCallsAnswered(rows);
    return {
      messages,
      turns: ASK_LIMITS.answerRounds - roundsSinceQuestion(messages),
    };
  } catch {
    return null;
  }
}

/** A conversation past the caps, the briefings it sends back counted. */
function conversationRefusal(
  deps: KeyGate,
  key: string,
  messages: readonly unknown[],
  briefings: unknown
): Response | null {
  const problem = conversationProblem(
    messages,
    lastQuestion(messages),
    briefings
  );
  return problem ? refuse(deps, problem, key) : null;
}

/** A key the turn does not relay: none, no secret to check it with in
 *  production, or a token the key check did not give for it. */
export async function keyRefusal(
  deps: KeyGate,
  key: string,
  props: AskRequestProps
): Promise<Response | null> {
  const fake = deps.scripted;
  if (!fake && !plausibleKey(key)) {
    return refuse(deps, "no-key", key);
  }
  const { secret } = deps;
  // a production server holds the key check: without its secret, no relay
  if (!(fake || secret) && deps.production) {
    return refuse(deps, "no-secret", key);
  }
  if (
    !fake &&
    secret &&
    !(await verifyAskToken(
      secret,
      props.token,
      props.provider,
      key,
      deps.now()
    ))
  ) {
    return refuse(deps, "bad-token", key);
  }
  return null;
}

/**
 * One answer turn. The checks run in this order, and the first that
 * fails answers alone (nothing after it runs, no adapter is built): the
 * body, the props, the key, the caps on the rows as sent less the
 * answers that carry nothing (`withoutEmptyAnswers`; the stand-ins
 * mending adds must not count), the answer's turns on the mended rows,
 * the site's Stadtwissen, a request already gone. Every refusal is JSON
 * `{ code, message }` from `ASK_FAILURES`, `no-store`, with one log line. An answer is the
 * run as server-sent events, scrubbed of the key and closed by an error
 * where the stream would not say why it stopped; the run stops when the
 * body is cancelled, the request aborts, or at `deadlineMs`. Rejects only
 * if a dependency throws; a provider's failure arrives in the stream.
 */
export async function answerTurn(
  request: {
    body: unknown;
    key: string;
    signal: AbortSignal;
    /** where the visitor stands, from the request's header */
    visitor?: AskVisitor | null;
  },
  deps: TurnDeps
): Promise<Response> {
  const { key } = request;
  let params: Awaited<ReturnType<typeof chatParamsFromRequestBody>>;
  try {
    params = await chatParamsFromRequestBody(request.body);
  } catch {
    return refuse(deps, "bad-request", key);
  }
  const props = parseAskProps(params.forwardedProps);
  if (typeof props === "string") {
    return refuse(deps, "bad-props", key, props);
  }
  const keyProblem = await keyRefusal(deps, key, props);
  if (keyProblem) {
    return keyProblem;
  }
  // an answer that came to nothing (a refusal) is neither sent nor counted
  const rows = withoutEmptyAnswers(params.messages);
  const tooMuch = conversationRefusal(deps, key, rows, [
    props.vorab,
    props.bedienung,
  ]);
  if (tooMuch) {
    return tooMuch;
  }
  // a stopped answer's unanswered call would make the provider refuse
  const history = answerHistory(rows);
  if (history === null) {
    return refuse(deps, "bad-request", key);
  }
  if (history.turns <= 0) {
    return refuse(deps, "too-many-steps", key);
  }
  const known = await deps.knowledgeFor(props.site);
  if (!known) {
    return refuse(deps, "no-knowledge", key);
  }
  // the model's run and the response's delivery stop apart: the deadline
  // stops the run, and the response still carries the error that says so
  const abortController = new AbortController();
  const runController = new AbortController();
  // a closed tab or a cancelled body stops the run too
  const stop = () => runController.abort();
  abortController.signal.addEventListener("abort", stop);
  request.signal.addEventListener("abort", () => abortController.abort());
  if (request.signal.aborted) {
    return refuse(deps, "gone", key);
  }
  const loop = new AnswerLoop(history.turns);
  const visitor = request.visitor ?? null;
  const { briefings, fresh } = requestBriefings(
    {
      knowledge: known.knowledge,
      messages: history.messages,
      site: known.site,
      visitor,
    },
    props.vorab
  );
  const stream = runAsk({
    briefings,
    adapter: deps.adapterFor(props, key),
    abortController: runController,
    loop,
    knowledge: known.knowledge,
    messages: history.messages,
    reasoning: askReasoning(props.provider, props.model),
    ...(params.resume ? { resume: params.resume } : {}),
    ...(params.parentRunId ? { parentRunId: params.parentRunId } : {}),
    site: known.site,
    runId: params.runId,
    threadId: params.threadId,
    today: new Date(deps.now()),
    visitor,
    voice: props.voice,
    surfaces: parseSurfaces(props.bedienung, questionCount(history.messages)),
  });
  // the host ends the function at its limit without a word: end the
  // answer a little before, with an error the visitor sees
  const deadline = setTimeout(
    () => runController.abort(DEADLINE),
    deps.deadlineMs
  );
  return toServerSentEventsResponse(
    ended(
      scrubbed(withBriefingEvent(stream, fresh), key),
      runController.signal,
      () => clearTimeout(deadline),
      loop
    ),
    {
      abortController,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
