/**
 * *Frag die Stadt* (ADR 0056): the chat about the city, run with the
 * visitor's own key. What the browser and the server share of it — the
 * providers and their curated models, how a key names its provider, the
 * caps a conversation keeps to — as pure data and functions. No THREE, no
 * DOM, no network: the server route (`app/api/frag/route.ts`) and the card
 * (`app/_components/ask-city.tsx`) both read it. The prompt is the
 * server's (`ask-prompt.ts`).
 */
import { QUESTION_CHARS } from "./ask-failure";
import { headerMetres, headerText, parseAskSelection } from "./ask-selection";
import type { AskSelection } from "./ask-selection";
import type { AskRefusalCode } from "./ask-failure";

/** A provider the chat can run on, with the visitor's key. */
export type AskProviderId =
  | "anthropic"
  | "gateway"
  | "google"
  | "openai"
  | "openrouter";

/** Who made a model: the picker's groups. */
type AskMaker = "Anthropic" | "Google" | "OpenAI";

export interface AskModel {
  id: string;
  /** its name as its maker writes it */
  label: string;
  /** what it is good for, in a word (German, like the HUD) */
  hint: string;
  maker: AskMaker;
}

export interface AskProviderDef {
  /**
   * The request that proves a key, no tokens spent: the provider's list of
   * models, or its key's own record. `bearer` puts the key in an
   * `Authorization` header, `anthropic` in Anthropic's `x-api-key`,
   * `google` in Google's `x-goog-api-key`.
   */
  check: { auth: "anthropic" | "bearer" | "google"; url: string };
  id: AskProviderId;
  /** where a visitor makes a key */
  keysUrl: string;
  label: string;
  /** the first is the default: fast and cheap */
  models: readonly AskModel[];
  /** how a key of this provider begins (a hint, not a check) */
  prefix: string;
}

// The curated models (December 2026): each maker's fast one first, then
// its most thorough, every one with tool calls. A gateway names them
// `maker/model`, with dots for Anthropic's dashes.
const CLAUDE = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", hint: "schnell" },
  { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", hint: "ausgewogen" },
  { id: "claude-opus-5-6", label: "Claude Opus 5.6", hint: "gründlich" },
].map((m) => ({ ...m, maker: "Anthropic" as const }));
const GPT = [
  { id: "gpt-6-luna", label: "GPT-6 Luna", hint: "schnell" },
  { id: "gpt-6.1-sol", label: "GPT-6.1 Sol", hint: "gründlich" },
].map((m) => ({ ...m, maker: "OpenAI" as const }));
const GEMINI = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", hint: "schnell" },
  { id: "gemini-4-argon", label: "Gemini 4 Argon", hint: "gründlich" },
].map((m) => ({ ...m, maker: "Google" as const }));

/** Every maker's models as a gateway names them. */
const ROUTED: readonly AskModel[] = [
  ...CLAUDE.map((m) => ({
    ...m,
    id: `anthropic/${m.id.replace(/-(?<major>\d+)-(?<minor>\d+)$/u, "-$<major>.$<minor>")}`,
  })),
  ...GPT.map((m) => ({ ...m, id: `openai/${m.id}` })),
  ...GEMINI.map((m) => ({ ...m, id: `google/${m.id}` })),
];

/** In the order the picker lists them. */
export const ASK_PROVIDERS: readonly AskProviderDef[] = [
  {
    id: "anthropic",
    label: "Anthropic",
    prefix: "sk-ant-",
    keysUrl: "https://console.anthropic.com/settings/keys",
    check: { auth: "anthropic", url: "https://api.anthropic.com/v1/models" },
    models: CLAUDE,
  },
  {
    id: "openai",
    label: "OpenAI",
    prefix: "sk-",
    keysUrl: "https://platform.openai.com/api-keys",
    check: { auth: "bearer", url: "https://api.openai.com/v1/models" },
    models: GPT,
  },
  {
    id: "google",
    label: "Google Gemini",
    prefix: "AIza",
    keysUrl: "https://aistudio.google.com/apikey",
    check: {
      auth: "google",
      url: "https://generativelanguage.googleapis.com/v1beta/models",
    },
    models: GEMINI,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    prefix: "sk-or-",
    keysUrl: "https://openrouter.ai/settings/keys",
    check: { auth: "bearer", url: "https://openrouter.ai/api/v1/key" },
    models: ROUTED,
  },
  {
    id: "gateway",
    label: "Vercel AI Gateway",
    prefix: "vck_",
    keysUrl: "https://vercel.com/docs/ai-gateway/authentication",
    check: { auth: "bearer", url: "https://ai-gateway.vercel.sh/v1/credits" },
    models: ROUTED,
  },
];

export const ASK_PROVIDER_BY_ID: Readonly<
  Record<AskProviderId, AskProviderDef>
> = Object.fromEntries(ASK_PROVIDERS.map((p) => [p.id, p])) as Record<
  AskProviderId,
  AskProviderDef
>;

export function isAskProvider(value: unknown): value is AskProviderId {
  return typeof value === "string" && Object.hasOwn(ASK_PROVIDER_BY_ID, value);
}

/** Whether `model` is one the picker offers for `provider`. */
export function isAskModel(provider: AskProviderId, model: unknown): boolean {
  return ASK_PROVIDER_BY_ID[provider].models.some((m) => m.id === model);
}

/** A model's line: its id without the version at its end. */
const modelLine = (id: string) => id.replace(/[-.\d]+$/u, "");

/**
 * The model the picker offers for a stored choice: the same one, else the
 * newer one of its line (Sonnet 5.5 → 5.6), else the provider's first.
 */
export function offeredAskModel(
  provider: AskProviderId,
  model: unknown
): string {
  const { models } = ASK_PROVIDER_BY_ID[provider];
  if (typeof model !== "string") {
    return models[0].id;
  }
  const line = modelLine(model);
  return (
    models.find((m) => m.id === model) ??
    models.find((m) => modelLine(m.id) === line) ??
    models[0]
  ).id;
}

/**
 * The provider a key's prefix suggests, longest prefix first (`sk-ant-`
 * and `sk-or-` before OpenAI's bare `sk-`); null when none fits. Only a
 * hint for the picker: the server's check against the provider decides.
 */
export function providerForKey(key: string): AskProviderId | null {
  const trimmed = key.trim();
  const byLength = [...ASK_PROVIDERS].sort(
    (a, b) => b.prefix.length - a.prefix.length
  );
  return byLength.find((p) => trimmed.startsWith(p.prefix))?.id ?? null;
}

/** A key as the card shows it once it is set: its start and its end. */
export function maskedKey(key: string): string {
  const k = key.trim();
  return k.length <= 12 ? "•••" : `${k.slice(0, 7)}…${k.slice(-4)}`;
}

/**
 * Whether a string can be a key at all: printable ASCII without spaces, of
 * a plausible length. It keeps a pasted sentence or a header injection
 * (a newline) from ever reaching a provider.
 */
export function plausibleKey(key: string): boolean {
  return /^[\u0021-\u007E]{20,300}$/u.test(key);
}

/**
 * The header that carries the visitor's key to the site's two routes —
 * never a body field or a URL, so no request log that records either
 * holds it. The routes forward it to the provider and drop it.
 */
export const ASK_KEY_HEADER = "x-frag-key";

/**
 * The header that carries, with every question, where the visitor stands
 * in the model — the camera's pose, mode, scene time, style and layers,
 * never the device's location — as URI-encoded JSON. The server briefs
 * the model and rounds a nearby search on the visitor from it, so neither
 * costs a round trip through the browser and another model turn. A
 * header, not a body field: the client library sends a resumed run's
 * body without the request's own fields.
 */
export const ASK_VISITOR_HEADER = "x-frag-ort";

/** Where the visitor stands, as the server takes it from the header. */
export interface AskVisitor {
  x: number;
  y: number;
  hoehe_ue_nn?: number;
  blick_grad?: number;
  neigung_grad?: number;
  modus?: string;
  zeit?: string;
  /** the same instant for the tools: the city's clock, "2026-07-18T14:00" */
  uhr?: string;
  stil?: string;
  ebenen?: string[];
  /** the screen's width over its height: how `zeige` frames for it */
  seitenverhaeltnis?: number;
  /** what the Detailansicht shows, if it is open (`ask-selection.ts`) */
  auswahl?: AskSelection;
  /** how many variants of a design of theirs are loaded (1: one design);
   *  absent without one. All a question says of it: its measures come only
   *  when the model asks for them (`miss_entwurf`, ADR 0054) */
  entwurf?: number;
}

/** The most variants a header may claim. */
const VARIANTS_MAX = 99;

/** A header's count of loaded variants: a whole number from one on. */
const headerVariants = (n: unknown): number | undefined =>
  Number.isInteger(n) && (n as number) > 0 && (n as number) <= VARIANTS_MAX
    ? (n as number)
    : undefined;

/** The most characters the visitor header may carry. */
const VISITOR_CHARS = 1000;
const VISITOR_NUMBERS = ["hoehe_ue_nn", "blick_grad", "neigung_grad"] as const;
/** The most characters a word of the visitor header may have. */
const VISITOR_WORD_CHARS = 80;
const VISITOR_WORDS = ["modus", "zeit", "uhr", "stil"] as const;

/**
 * The visitor header, checked: a position (x, y) and what else it names
 * of the moment, each field typed and short; null for no header, a scene
 * still loading or anything else.
 */
export function parseAskVisitor(raw: string | null): AskVisitor | null {
  if (!raw || raw.length > VISITOR_CHARS) {
    return null;
  }
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const x = headerMetres(v?.x);
  const y = headerMetres(v?.y);
  if (x === undefined || y === undefined) {
    return null;
  }
  const out: AskVisitor = { x, y };
  for (const k of VISITOR_NUMBERS) {
    const n = headerMetres(v[k]);
    if (n !== undefined) {
      out[k] = n;
    }
  }
  for (const k of VISITOR_WORDS) {
    const w = headerText(v[k], VISITOR_WORD_CHARS);
    if (w !== undefined) {
      out[k] = w;
    }
  }
  const aspect = v.seitenverhaeltnis;
  if (typeof aspect === "number" && aspect >= 0.2 && aspect <= 5) {
    out.seitenverhaeltnis = Math.round(aspect * 100) / 100;
  }
  const auswahl = parseAskSelection(v.auswahl);
  if (auswahl) {
    out.auswahl = auswahl;
  }
  const entwurf = headerVariants(v.entwurf);
  if (entwurf !== undefined) {
    out.entwurf = entwurf;
  }
  if (Array.isArray(v.ebenen)) {
    out.ebenen = v.ebenen
      .filter(
        (e): e is string => typeof e === "string" && /^[a-zA-Z]{1,24}$/u.test(e)
      )
      .slice(0, 16);
  }
  return out;
}

/** The visitor header's value for `pose` (the scene's `where()`), or
 *  null while the scene has no pose. */
export function askVisitorHeader(pose: Record<string, unknown>): string | null {
  if (typeof pose.x !== "number" || typeof pose.y !== "number") {
    return null;
  }
  const raw = encodeURIComponent(JSON.stringify(pose));
  return raw.length <= VISITOR_CHARS ? raw : null;
}

/** A provider's model by its id, as the catalogue lists it. */
export function askModel(
  provider: AskProviderId,
  model: string
): AskModel | undefined {
  return ASK_PROVIDER_BY_ID[provider].models.find((m) => m.id === model);
}

/**
 * How hard a model thinks for an answer: not at all for a fast one (the
 * provider's nearest level, where it cannot switch thinking off), a
 * little for the others. A provider's default effort is often high, and
 * a city guide's answer is a few lookups and five sentences: the default
 * made even the fast models slow.
 */
export function askReasoning(
  provider: AskProviderId,
  model: string
): "low" | "off" {
  return askModel(provider, model)?.hint === "schnell" ? "off" : "low";
}

// --- caps ---------------------------------------------------------------------

/**
 * What one conversation may hold and do. The visitor pays for it with
 * their key, the site for the function that relays it: a long or looping
 * conversation is cut off here, not by a bill.
 */
export const ASK_LIMITS = {
  /** characters of one question */
  questionChars: QUESTION_CHARS,
  /** messages the server takes (questions, answers, tool results): an
   *  answer with a search, a view and its follow-ups is seven of them;
   *  the characters below are the cost's real bound */
  messages: 48,
  /** characters of the whole conversation the server takes */
  conversationChars: 60_000,
  /** model turns of one request (each tool round is one) */
  iterations: 8,
  /** model turns of one answer, across the requests a scene tool resumes */
  answerRounds: 12,
  /** entries one search or neighbourhood tool returns */
  results: 12,
  /** the radius the neighbourhood tool reaches (m) */
  radius: 400,
  /** the radius a count or a ranking reaches round a point (m) */
  countRadius: 3000,
  /** how long a checked key's token lasts (ms) */
  tokenMs: 12 * 3600 * 1000,
} as const;

/** What the server reads of a request beyond the messages. */
export interface AskRequestProps {
  model: string;
  provider: AskProviderId;
  site: string;
  token: string;
  /** the answers are read aloud (the Sprachführer): the prompt says so */
  voice: boolean;
  /** the briefings the card was handed, one per question, unchecked
   *  (`parseBriefings`) */
  vorab?: unknown;
  /** the page's controls and the visitor's changes, one per question,
   *  unchecked (`parseSurfaces`) */
  bedienung?: unknown;
}

/**
 * The request's `forwardedProps`, checked: a provider and one of its
 * curated models (no free model id, so a visitor's key cannot be pointed
 * at a model the site did not choose), a site id, and the token the key
 * check issued. A string naming the problem otherwise.
 */
export function parseAskProps(
  props: Record<string, unknown>
): AskRequestProps | string {
  const { model, provider, site, token, voice, vorab, bedienung } = props;
  if (!isAskProvider(provider)) {
    return "unbekannter Anbieter";
  }
  if (typeof model !== "string" || !isAskModel(provider, model)) {
    return "unbekanntes Modell";
  }
  if (typeof site !== "string" || !/^[a-z]{2,24}$/u.test(site)) {
    return "unbekannte Stadt";
  }
  return {
    model,
    provider,
    site,
    token: typeof token === "string" ? token : "",
    voice: voice === true,
    ...(vorab === undefined ? {} : { vorab }),
    ...(bedienung === undefined ? {} : { bedienung }),
  };
}

/** The text of a message's content: a string, or its text parts. */
export function contentText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  return content
    .map((part: unknown) => {
      if (typeof part !== "object" || part === null) {
        return "";
      }
      const p = part as { content?: unknown; text?: unknown; type?: unknown };
      if (p.type !== "text") {
        return "";
      }
      if (typeof p.content === "string") {
        return p.content;
      }
      return typeof p.text === "string" ? p.text : "";
    })
    .join("");
}

/** The last question the visitor asked: the last user message's text. */
export function lastQuestion(messages: readonly unknown[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i] as {
      content?: unknown;
      parts?: unknown;
      role?: unknown;
    };
    if (m.role === "user") {
      return contentText(m.parts ?? m.content);
    }
  }
  return "";
}

/** The text a message carries, however a client shaped it. */
function messageChars(message: unknown): number {
  return JSON.stringify(message ?? "").length;
}

/**
 * Whether a conversation stays within the caps: a message count, the
 * whole conversation's characters (with what else the request adds to
 * it, `added`: the briefings the card sends back) and the last
 * question's. Null when it does, else the refusal's code (its words are
 * `ASK_FAILURES`').
 */
export function conversationProblem(
  messages: readonly unknown[],
  question: string,
  added?: unknown
): Extract<
  AskRefusalCode,
  "no-question" | "too-long" | "question-too-long"
> | null {
  if (messages.length === 0) {
    return "no-question";
  }
  if (messages.length > ASK_LIMITS.messages) {
    return "too-long";
  }
  const chars = messages.reduce<number>(
    (n, m) => n + messageChars(m),
    added === undefined ? 0 : messageChars(added)
  );
  if (chars > ASK_LIMITS.conversationChars) {
    return "too-long";
  }
  if (question.length > ASK_LIMITS.questionChars) {
    return "question-too-long";
  }
  return null;
}
