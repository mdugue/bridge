/**
 * Which sentences of a *Frag die Stadt* answer the twin's data bears out
 * (ADR 0056): each sentence's checkable claims — numbers from 10 up, years,
 * centuries, times of day — and the names the data knows are looked for in
 * what the answer's tools returned and in the server's briefing. A sentence whose
 * every number is found there is borne out, with the sources it rests on;
 * one with a number found nowhere is not, and the card marks it as the
 * model's own; a sentence without a number but with a known name is borne
 * out by it; the rest carry nothing to check. A text match, no second
 * model: it cannot read "Mitte des 18. Jahrhunderts" as 1743 unless the
 * century rule fits, and it cannot see a name the data never had. Pure.
 */

import { saidTimes, timeGap } from "./said-time";
import type { SaidTime } from "./said-time";
import { foldName } from "./stadtwissen";

/** What a sentence was checked against: a tool's result, the briefing. */
export interface EvidenceSource {
  /** what the card says when an entry names no source of its own */
  label: string;
  data: unknown;
}

export type SentenceStanding = "belegt" | "frei" | "unbelegt";

export interface WeighedSentence {
  text: string;
  standing: SentenceStanding;
  /** the sources a borne-out sentence rests on */
  quellen: string[];
  /** what those sources hold of it, as they write it ("George Bähr") */
  funde: string[];
}

/** A value the data holds, and the source that says it. */
interface Known {
  quelle: string;
  /** the value as the data writes it */
  fund: string;
  /** a statement about an entry (Wikidata's `aussagen`), not its name */
  said?: boolean;
  /** a number, a name folded (`folded`), or a time of day (minutes) */
  value: number | string | { at: number };
  /** a time of the scene, for which the data does not vouch as a fact */
  of?: ClockKind;
}

/** The smallest number a sentence's claim is checked for: smaller ones
 *  are mostly counts ("zwei Türme"), which no entry holds. */
const MIN_NUMBER = 10;
/** How far a measure may stray and still be the data's ("rund 90 m" for
 *  94.2 m). Years must match. */
const MEASURE_SLACK = 0.06;
/** The shortest name that counts as a name the data knows. */
const NAME_MIN = 5;

/** Abbreviations whose full stop ends no sentence. */
const ABBREVIATIONS =
  /(?:^|\s)(?:\p{L}|z\.\s?B|d\.\s?h|u\.\s?a|v\.\s?a|ca|bzw|bspw|etc|evtl|ggf|inkl|Jh|Jhd|Nr|St|Str|vgl|usw|Dr|Prof)$/u;

/** A number of one or two digits before a full stop: an ordinal ("im
 *  18. Jahrhundert", "am 3. Mai"), not a sentence's end; a year is one. */
const ORDINAL = /(?:^|\D)\d{1,2}$/u;

/**
 * A paragraph's sentences, with their spacing kept: a full stop, a
 * question or exclamation mark, followed by space and a capital or a
 * quote, ends one — not after an ordinal ("im 18. Jahrhundert") or an
 * abbreviation ("z. B.").
 */
export function sentencesOf(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?…]["“”»«']?\s+(?=["„“»«(]?\p{Lu})/gu)) {
    const end = (m.index ?? 0) + m[0].length;
    const before = text.slice(start, m.index ?? 0);
    const stop = m[0].startsWith(".");
    if (stop && (ORDINAL.test(before) || ABBREVIATIONS.test(before))) {
      continue;
    }
    out.push(text.slice(start, end));
    start = end;
  }
  if (start < text.length) {
    out.push(text.slice(start));
  }
  return out;
}

/** A number as German writes it: "1.200" is twelve hundred, "94,2" a
 *  decimal. */
function germanNumber(raw: string): number {
  const thousands = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/u.test(raw);
  const plain = thousands ? raw.replaceAll(".", "") : raw;
  return Number(plain.replace(",", "."));
}

/** A month's name right after a day's ordinal. */
const MONTH_AFTER =
  /^\.\s*(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)/u;

/** A claim a sentence makes: a number, a century ("18. Jahrhundert") or a
 *  time of day. */
export type Claim = { number: number } | { century: number } | SaidTime;

/** The numbers, centuries and times of day a sentence states. */
export function claimsOf(text: string): Claim[] {
  const { rest: sentence, times } = saidTimes(text);
  const claims: Claim[] = [...times];
  for (const m of sentence.matchAll(
    /(?<![\p{L}\d.,/])(?<n>\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)(?<century>\.\s*Jahrhundert|\.\s*Jh\.?)?(?![\p{L}\d])/gu
  )) {
    const n = germanNumber(m.groups?.n ?? "");
    const after = sentence.slice((m.index ?? 0) + m[0].length);
    if (!m.groups?.century && MONTH_AFTER.test(after)) {
      // a day of a month ("am 21. Dezember"): today's date is the prompt's
      continue;
    }
    if (m.groups?.century) {
      claims.push({ century: n });
    } else if (Number.isFinite(n) && n >= MIN_NUMBER) {
      claims.push({ number: n });
    }
  }
  return claims;
}

/** The keys whose strings are names the data knows; under `aussagen`
 *  (Wikidata's statements) every value is one, "; " between several. */
const NAME_KEYS = new Set([
  "name",
  "adresse",
  "teil_von",
  "label",
  "ziel",
  "naechster_halt",
  "haelt_an",
]);

/** Keys whose values are no fact about the city: ids, links, positions
 *  in the scene's metres, a distance from the visitor, the view, what a
 *  count or a ranking was asked. A year an answer invents must not fit
 *  one of them by chance. */
const NOT_FACTS = new Set([
  "id",
  "wikidata",
  "quellen",
  "links",
  "x",
  "y",
  "abstand",
  "umkreis_m",
  "platz",
  "blick_grad",
  "neigung_grad",
  "gebaeudeteile",
  "lizenz",
  "vermerk",
]);

/** A number standing alone, not inside an id or a word ("Q1743", "B170"),
 *  a decimal whole ("91,24"). */
const LONE_NUMBER = /(?<![\p{L}\d.,])\d+(?:[.,]\d+)?(?![\p{L}\d])/gu;
/** A time of day in the data ("21:05", "Mittwoch, … um 14:30"). */
const DATA_CLOCK = /(?<![\d:.,])(?<h>[01]?\d|2[0-4]):(?<m>[0-5]\d)(?![\d:])/gu;
/** What a time in the scene is: the sun's rise, set and dusk, or the clock
 *  it is set to. */
type ClockKind = "sonne" | "zeit";
/** Keys that hold such times and nothing else to vouch for: a year or a
 *  height must not fit a minute or the scene's date by chance. */
const isClockKey = (key: string): key is ClockKind =>
  key === "sonne" || key === "zeit";
/** A sentence about the sun: only such a one do its times bear out, or
 *  "schließt um 18 Uhr" would rest on a sunset at 18:10. */
const ABOUT_SUN =
  /sonne|dämmer|blaue[nr]? stunde|dunkel|\bhell\b|\bsun|dusk|dawn|\bdark/iu;
/** A German date's year ("15.2.1945" holds 1945), which `LONE_NUMBER`
 *  cannot take apart from the day. */
const DATE_YEAR = /(?<![\d.])\d{1,2}\.\d{1,2}\.(?<year>\d{4})(?!\d)/gu;

/** A number of the data as a find writes it: no grouping, a year is one. */
const NUMBER_DE = new Intl.NumberFormat("de-DE", {
  maximumFractionDigits: 1,
  useGrouping: false,
});

/** A string folded as the Stadtwissen folds names (`foldName`), with a
 *  space at either end for a whole-word match. */
const folded = (s: string) => ` ${foldName(s)} `;

/** The names a value holds ("A; B" holds two), each with its folded form;
 *  too short or letterless ones left out. */
const namesOf = (v: string): { fund: string; value: string }[] =>
  v
    .split("; ")
    .map((fund) => ({ fund, value: folded(fund) }))
    .filter(
      ({ value }) => value.length >= NAME_MIN + 2 && /[a-z]/u.test(value)
    );

/** The times of day and, unless only those count, the numbers a string
 *  holds ("1726–1743"). */
function figuresIn(v: string, of?: ClockKind): Omit<Known, "quelle">[] {
  const clocks = [...v.matchAll(DATA_CLOCK)].map((m) => ({
    fund: m[0],
    value: { at: Number(m.groups?.h) * 60 + Number(m.groups?.m) },
    of,
  }));
  if (of) {
    return clocks;
  }
  const numbers = [...v.matchAll(LONE_NUMBER)].map((m) => ({
    fund: m[0],
    value: Number(m[0].replace(",", ".")),
  }));
  const years = [...v.matchAll(DATE_YEAR)].map((m) => ({
    fund: m[0],
    value: Number(m.groups?.year),
  }));
  return [...clocks, ...numbers, ...years];
}

/** Every number and time the data holds and every name it knows, each
 *  with the source the nearest entry names (its `quelle`), else the
 *  source's label. Numbers inside strings count ("1726–1743"). */
function knownValues(sources: readonly EvidenceSource[]): Known[] {
  const out: Known[] = [];
  const walk = (
    v: unknown,
    at: { key: string; of?: ClockKind; quelle: string; said: boolean }
  ) => {
    const { key, of, quelle, said } = at;
    if (typeof v === "number") {
      if (!of) {
        out.push({ value: v, fund: NUMBER_DE.format(v), quelle });
      }
    } else if (typeof v === "string") {
      if (said || NAME_KEYS.has(key)) {
        out.push(...namesOf(v).map((name) => ({ ...name, quelle, said })));
      }
      if (!v.includes("://")) {
        out.push(...figuresIn(v, of).map((f) => ({ ...f, quelle })));
      }
    } else if (Array.isArray(v)) {
      for (const x of v) {
        walk(x, at);
      }
    } else if (typeof v === "object" && v !== null) {
      const own = (v as { quelle?: unknown }).quelle;
      for (const [k, x] of Object.entries(v)) {
        if (k !== "quelle" && !NOT_FACTS.has(k)) {
          walk(x, {
            key: k,
            of: of ?? (isClockKey(k) ? k : undefined),
            quelle: typeof own === "string" ? own : quelle,
            said: said || key === "aussagen",
          });
        }
      }
    }
  };
  for (const s of sources) {
    walk(typeof s.data === "string" ? parsed(s.data) : s.data, {
      key: "",
      quelle: s.label,
      said: false,
    });
  }
  return out;
}

/** A tool's result as the stream carries it: JSON, or the text itself. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** How far a known value lies from a claim it stands for, null when it
 *  does not. A year (a whole number from 1000 to 2100) must match; a
 *  measure may stray a little. */
function gapOf(claim: Claim, { of, value: known }: Known): number | null {
  if ("at" in claim) {
    return typeof known === "object"
      ? timeGap(claim, known.at, of === "sonne")
      : null;
  }
  if (typeof known !== "number") {
    return null;
  }
  if ("century" in claim) {
    return Number.isInteger(known) &&
      known >= 1000 &&
      known <= 2100 &&
      Math.floor((known - 1) / 100) + 1 === claim.century
      ? 0
      : null;
  }
  const n = claim.number;
  const gap = Math.abs(n - known);
  const year = Number.isInteger(n) && n >= 1000 && n <= 2100;
  const slack = year ? 0 : Math.max(0.5, known * MEASURE_SLACK);
  return gap <= slack ? gap : null;
}

/** The known value that stands for a claim, the nearest of several: the
 *  card shows it beside the sentence. */
function nearest(claim: Claim, known: readonly Known[]): Known | undefined {
  let best: Known | undefined;
  let least = Number.POSITIVE_INFINITY;
  for (const k of known) {
    const gap = gapOf(claim, k);
    if (gap !== null && gap < least) {
      best = k;
      least = gap;
    }
  }
  return best;
}

/** The known names a sentence states. A stated fact ("George Bähr" as the
 *  architect) bears a sentence out before an entry's mere name
 *  ("Frauenkirche" in a ranking): only when it states none does the
 *  name's source count. Known names are folded already (`knownValues`). */
function namesIn(sentence: string, known: readonly Known[]): Known[] {
  const text = folded(sentence);
  const hits = known.filter(
    (k) => typeof k.value === "string" && text.includes(k.value)
  );
  const facts = hits.filter((k) => k.said === true);
  return facts.length > 0 ? facts : hits;
}

const unique = (xs: readonly string[]) => [...new Set(xs)];

/** A sentence borne out by what the data holds of it, with at most `most`
 *  sources. */
function borneOut(
  text: string,
  by: readonly Known[],
  most = by.length
): WeighedSentence {
  const quellen = unique(by.map((k) => k.quelle)).slice(0, most);
  const funde = by.filter((k) => quellen.includes(k.quelle));
  return {
    text,
    standing: "belegt",
    quellen,
    funde: unique(funde.map((k) => k.fund)),
  };
}

/** One sentence weighed against what the data holds. The time the scene is
 *  set to excuses a claim and bears none out: the model may have set it. */
function weigh(text: string, known: readonly Known[]): WeighedSentence {
  const claims = claimsOf(text);
  if (claims.length > 0) {
    const sunny = ABOUT_SUN.test(text);
    const facts = known.filter(
      (k) => k.of === undefined || (k.of === "sonne" && sunny)
    );
    const clock = known.filter((k) => k.of === "zeit");
    const found: Known[] = [];
    for (const claim of claims) {
      const fact = nearest(claim, facts);
      if (fact) {
        found.push(fact);
      } else if (!nearest(claim, clock)) {
        return { text, standing: "unbelegt", quellen: [], funde: [] };
      }
    }
    if (found.length === 0) {
      return { text, standing: "frei", quellen: [], funde: [] };
    }
    // the statements the same sources hold of it are finds too
    const beside = namesIn(text, known).filter(
      (k) => k.said && found.some((f) => f.quelle === k.quelle)
    );
    return borneOut(text, [...found, ...beside]);
  }
  const names = namesIn(text, known);
  return names.length > 0
    ? borneOut(text, names, 2)
    : { text, standing: "frei", quellen: [], funde: [] };
}

/**
 * An answer's paragraphs, each as its sentences weighed against the
 * sources. The sentences of a paragraph joined give the paragraph back.
 */
export function weighAnswer(
  paragraphs: readonly string[],
  sources: readonly EvidenceSource[]
): WeighedSentence[][] {
  const known = knownValues(sources);
  return paragraphs.map((p) => sentencesOf(p).map((s) => weigh(s, known)));
}

/**
 * A paragraph's sentences in passages: neighbours the same sources bear
 * out are one, so the card marks the source once after them; every other
 * sentence stands alone.
 */
export function passagesOf(
  sentences: readonly WeighedSentence[]
): WeighedSentence[][] {
  const out: WeighedSentence[][] = [];
  const same = (a: WeighedSentence, b: WeighedSentence) =>
    a.standing === "belegt" &&
    b.standing === "belegt" &&
    a.quellen.join("\n") === b.quellen.join("\n");
  for (const s of sentences) {
    const last = out.at(-1);
    if (last?.[0] && same(last[0], s)) {
      last.push(s);
    } else {
      out.push([s]);
    }
  }
  return out;
}

/** How many sentences are borne out and how many are not. */
export function evidenceCount(weighed: readonly WeighedSentence[][]): {
  belegt: number;
  unbelegt: number;
} {
  const all = weighed.flat();
  return {
    belegt: all.filter((s) => s.standing === "belegt").length,
    unbelegt: all.filter((s) => s.standing === "unbelegt").length,
  };
}
