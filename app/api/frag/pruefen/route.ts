/**
 * POST /api/frag/pruefen — the Prüfstand of *Frag die Stadt* (ADR 0056,
 * lib/city/ask-qa.ts), for the card's panel behind `?pruefstand=1`.
 * Stateless, four kinds of request:
 *
 * - `{ art: "plan", site, orte }`: the places and every case of a run,
 *   from the site's Stadtwissen — no key, nothing spent.
 * - `{ art: "fall", site, provider, model, token, fall }` with the key
 *   in `x-frag-key`: one case asked of `model` as a visitor standing at
 *   its place would ask it (the same prompt, tools and loop as
 *   /api/frag; `was_ist_da` answered from the twin, as there is no
 *   browser view). The answer and its timings come back as JSON.
 * - `{ art: "urteil", site, provider, model, token, fall, antwort }`
 *   with the key: that answer judged by `model`. A request of its own,
 *   so a slow answer and a thorough judge each have the function's
 *   whole time.
 * - `{ art: "norm", site, provider, model, token, norm }` with the key:
 *   one question about a design of known measures (ask-norm.ts), asked
 *   the same way, and what is wrong with the answer — no judge, nothing
 *   spent beyond it.
 *
 * The key goes to the provider and nowhere else; nothing is kept or
 * logged but a refusal's reason code.
 */
import { chat } from "@tanstack/ai";
import { scrubSecrets } from "@tanstack/ai/byok";
import {
  ASK_KEY_HEADER,
  ASK_LIMITS,
  askReasoning,
  parseAskProps,
} from "@/lib/city/ask-city";
import type { AskVisitor } from "@/lib/city/ask-city";
import { askPromptSite } from "@/lib/city/ask-prompt";
import {
  normCases,
  normFaults,
  normMeasured,
  normVisitor,
} from "@/lib/city/ask-norm";
import {
  answerRecorder,
  judgeMessage,
  QA_JUDGE_PROMPT,
  QA_VERDICT,
  RESULT_CHARS,
  VORAB_CHARS,
  qaCases,
  qaLook,
  qaPlaces,
  qaVisitor,
} from "@/lib/city/ask-qa";
import type { QaAnswer, QaCase, QaPlace } from "@/lib/city/ask-qa";
import {
  keyRefusal,
  refuse,
  runAsk,
  runBriefing,
  scrubbed,
} from "@/lib/city/ask-run";
import { briefingText } from "@/lib/city/ask-briefing";
import type { Briefing } from "@/lib/city/ask-briefing";
import type { AskRun, KeyGate } from "@/lib/city/ask-run";
import type { Knowledge } from "@/lib/city/ask-knowledge";
import { siteById } from "@/sites";
import { askAdapter, fakeAskAdapter, fakeJudgeAdapter } from "../adapters";
import { fakeModel } from "../env";
import { siteKnowledge } from "../knowledge";

// an answer is up to eight model turns: as long as /api/frag allows one
export const maxDuration = 300;
/** A case's answer is ended a little before the host would end the
 *  function without a word (ms). */
const DEADLINE_MS = (maxDuration - 10) * 1000;

/** The most places a run asks at. */
const MAX_PLACES = 8;

const NO_STORE = { "Cache-Control": "no-store" };

/** A finite number. */
const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);

/** A finite number, not below zero. */
const notNegative = (n: unknown): n is number => finite(n) && n >= 0;

/** A string of one to `max` characters. */
const text = (t: unknown, max: number): t is string =>
  typeof t === "string" && t.length > 0 && t.length <= max;

/** A case as the panel sends it back, checked: the plan's shape, short. */
function parseCase(value: unknown): QaCase | null {
  const c = value as Partial<QaCase> | null;
  const p = c?.place;
  if (!(
    c &&
    p &&
    text(c.id, 40) &&
    text(c.kind, 12) &&
    text(c.question, ASK_LIMITS.questionChars) &&
    text(c.template, ASK_LIMITS.questionChars) &&
    text(c.at, 40) &&
    !Number.isNaN(Date.parse(c.at)) &&
    text(p.name, 120) &&
    finite(p.x) &&
    finite(p.y) &&
    finite(p.heading) &&
    (p.ground === null || finite(p.ground)) &&
    (p.ahead === null || text(p.ahead, 40))
  )) {
    return null;
  }
  return c as QaCase;
}

/** The most an answer the judge reads may carry: its text, its calls. */
const ANSWER_CHARS = 8000;
const ANSWER_CALLS = 24;

/** An answer as the panel sends it back to be judged, checked and
 *  capped: what the judge reads is what the case's request recorded. */
function parseAnswer(value: unknown): QaAnswer | null {
  const a = value as Partial<QaAnswer> | null;
  if (!(
    a &&
    typeof a.text === "string" &&
    a.text.length <= ANSWER_CHARS &&
    Array.isArray(a.calls) &&
    a.calls.length <= ANSWER_CALLS &&
    notNegative(a.totalMs) &&
    notNegative(a.turns) &&
    (a.firstTextMs === null || notNegative(a.firstTextMs))
  )) {
    return null;
  }
  const calls = a.calls.flatMap((call) =>
    typeof call?.name === "string" && call.name.length <= 40
      ? [
          {
            name: call.name,
            input: call.input,
            ...(typeof call.result === "string"
              ? { result: call.result.slice(0, RESULT_CHARS) }
              : {}),
          },
        ]
      : []
  );
  return {
    calls,
    firstTextMs: a.firstTextMs ?? null,
    text: a.text,
    totalMs: a.totalMs,
    turns: a.turns,
    ...(typeof a.vorab === "string"
      ? { vorab: a.vorab.slice(0, VORAB_CHARS) }
      : {}),
    ...(typeof a.error === "string" ? { error: a.error.slice(0, 300) } : {}),
  };
}

/** The key check and refusals, bound as /api/frag binds them. */
function gate(scripted: boolean): KeyGate {
  return {
    log: (line) => console.warn(line),
    now: Date.now,
    production: process.env.NODE_ENV === "production",
    scripted,
    secret: process.env.FRAG_SECRET,
  };
}

export async function POST(request: Request): Promise<Response> {
  const fake = fakeModel();
  const deps = gate(fake);
  const key = request.headers.get(ASK_KEY_HEADER)?.trim() ?? "";
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (typeof body !== "object" || body === null) {
    return refuse(deps, "bad-request", key);
  }
  const site = siteById(typeof body.site === "string" ? body.site : "");
  const knowledge = site ? await siteKnowledge(site.id) : null;
  if (!(site && knowledge)) {
    return refuse(deps, "no-knowledge", key);
  }
  const promptSite = askPromptSite(site);
  if (body.art === "plan") {
    const count = Math.min(
      Math.max(Math.round(Number(body.orte) || 4), 1),
      MAX_PLACES
    );
    const places = qaPlaces(knowledge, count);
    return Response.json(
      {
        orte: places,
        faelle: qaCases(knowledge, promptSite, places, new Date()),
      },
      { headers: NO_STORE }
    );
  }
  const props = parseAskProps({ ...body, voice: false });
  if (typeof props === "string") {
    return refuse(deps, "bad-props", key, props);
  }
  const refused = await keyRefusal(deps, key, props);
  if (refused) {
    return refused;
  }
  const abortController = new AbortController();
  request.signal.addEventListener("abort", () => abortController.abort());
  const bench: Bench = {
    abortController,
    adapter: () => askAdapter(props.provider, props.model, key),
    fake,
    key,
    knowledge,
    reasoning: askReasoning(props.provider, props.model),
    site: promptSite,
  };
  if (body.art === "norm") {
    const done = await normAsked(bench, body.norm, site.fallbackLatLng);
    return done ?? refuse(deps, "bad-request", key, "bad-case");
  }
  const c = parseCase(body.fall);
  if (!c) {
    return refuse(deps, "bad-request", key, "bad-case");
  }
  if (body.art === "urteil") {
    const answer = parseAnswer(body.antwort);
    return answer
      ? await judged(c, answer, bench)
      : refuse(deps, "bad-request", key, "bad-answer");
  }
  const { answer, briefing } = await asked(bench, {
    place: c.place,
    question: c.question,
    today: new Date(c.at),
    visitor: qaVisitor(c),
  });
  // the judge reads what the model had under the question too
  return Response.json(
    { antwort: { ...answer, ...judgedBriefing(briefing) } },
    { headers: NO_STORE }
  );
}

/** What a request asks with: the model, the key, the twin. */
interface Bench {
  abortController: AbortController;
  adapter: () => ReturnType<typeof askAdapter>;
  fake: boolean;
  key: string;
  knowledge: Knowledge;
  reasoning: ReturnType<typeof askReasoning>;
  site: ReturnType<typeof askPromptSite>;
}

/** One question asked as a visitor at `place` would ask it, recorded. */
async function asked(
  bench: Bench,
  ask: {
    place: QaPlace;
    question: string;
    today: Date;
    visitor: AskVisitor;
    /** a design's measures, in place of the browser's */
    measureDesign?: AskRun["measureDesign"];
  },
  resultChars?: number
): Promise<{ answer: QaAnswer; briefing: Briefing | null }> {
  const { abortController, key, knowledge, site } = bench;
  const messages = [{ role: "user" as const, content: ask.question }];
  const briefing = runBriefing({
    knowledge,
    messages,
    site,
    visitor: ask.visitor,
  });
  const record = answerRecorder(resultChars);
  const start = Date.now();
  const stream = runAsk({
    briefings: [briefing],
    adapter: bench.fake ? fakeAskAdapter() : bench.adapter(),
    abortController,
    knowledge,
    look: () => qaLook(knowledge, ask.place),
    measureDesign: ask.measureDesign,
    messages,
    reasoning: bench.reasoning,
    site,
    threadId: crypto.randomUUID(),
    today: ask.today,
    visitor: ask.visitor,
  });
  // ended before the host's limit: the answer so far comes back, marked
  let late = false;
  const deadline = setTimeout(() => {
    late = true;
    abortController.abort();
  }, DEADLINE_MS);
  try {
    for await (const chunk of scrubbed(stream, key)) {
      record.take(chunk, Date.now() - start);
    }
  } finally {
    clearTimeout(deadline);
  }
  if (late) {
    record.answer.error = "Die Antwort brauchte zu lange.";
  }
  return { answer: record.answer, briefing };
}

/** The question `id` about a design of known measures, and what is wrong
 *  with its answer; null for an unknown one. */
async function normAsked(
  bench: Bench,
  id: unknown,
  latLng: { lat: number; lng: number }
): Promise<Response | null> {
  const today = new Date();
  const c = normCases(today, latLng).find((n) => n.id === id);
  const [place] = qaPlaces(bench.knowledge, 1);
  if (!(c && place)) {
    return null;
  }
  const { answer, briefing } = await asked(
    bench,
    {
      measureDesign: (ask) => normMeasured(c, ask, { latLng, place, today }),
      place,
      question: c.question,
      today,
      visitor: normVisitor(c, place, today),
    },
    // the check reads the tools' whole results
    Infinity
  );
  return Response.json(
    {
      norm: {
        text: answer.text,
        totalMs: answer.totalMs,
        faults: normFaults(c, answer, briefing),
      },
    },
    { headers: NO_STORE }
  );
}

/** The briefing as the judge reads it, none when there was none. */
function judgedBriefing(briefing: Briefing | null): { vorab?: string } {
  return briefing
    ? { vorab: briefingText(briefing).slice(0, VORAB_CHARS) }
    : {};
}

/** The verdict on one answer, or the judge's error, as JSON. */
async function judged(
  c: QaCase,
  answer: QaAnswer,
  run: Bench
): Promise<Response> {
  // ended before the host's limit, as an answer is: Gemini's client
  // bounds no call (adapters.ts), and the host's end says nothing
  let late = false;
  const deadline = setTimeout(() => {
    late = true;
    run.abortController.abort();
  }, DEADLINE_MS);
  try {
    const verdict = await chat({
      adapter: run.fake ? fakeJudgeAdapter() : run.adapter(),
      messages: [
        {
          role: "user",
          content: judgeMessage(c, answer, run.site.layers),
        },
      ],
      systemPrompts: [QA_JUDGE_PROMPT],
      outputSchema: QA_VERDICT,
      reasoning: { level: "low", summary: false },
      threadId: crypto.randomUUID(),
      abortController: run.abortController,
    });
    return Response.json({ urteil: verdict }, { headers: NO_STORE });
  } catch (error) {
    let reason = "Die Bewertung schlug fehl.";
    if (late) {
      reason = "Die Bewertung brauchte zu lange.";
    } else if (error instanceof Error) {
      reason = error.message;
    }
    return Response.json(
      { urteil: null, urteil_fehler: scrubSecrets(reason, [run.key]) },
      { headers: NO_STORE }
    );
  } finally {
    clearTimeout(deadline);
  }
}
