/**
 * The times of day a text states, for the evidence check of *Frag die
 * Stadt* (`ask-evidence.ts`): as German prose writes them ("21:05",
 * "21.05 Uhr", "21 Uhr", "14 Uhr 30", "zwischen 17 und 18 Uhr"), as an
 * English answer does ("8:58 pm"), and as the data does ("21:05"). Pure.
 */

const DAY_MIN = 24 * 60;
/** How far a time may lie from the full hour that stands for it (min). */
const HOUR_SLACK = 30;

/** A time of day as a sentence states it. */
export interface SaidTime {
  /** minutes after midnight */
  at: number;
  /** only the hour was said ("gegen 21 Uhr") */
  hourOnly: boolean;
}

/** What follows a time in prose: "Uhr" (with its minutes, "14 Uhr 30"),
 *  "pm", and "am" where it cannot be the German word ("Nr. 10 am Markt"). */
const UNIT = String.raw`\s*(?<uhr>Uhr)(?!\p{L})(?:\s+(?<late>[0-5]\d)(?![\p{L}\d.,:]))?|\s*(?<pm>p\.?m)(?!\p{L})|(?<am>am(?!\p{L})|\s*a\.m|\s+am(?=[.,;!?)]|$))`;
/** A range's start takes its end's unit: "17 und 18 Uhr". */
const RANGE = String.raw`(?=\s*(?:und|bis|and|to|–|-)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:(?<uhrEnd>Uhr)|(?<pmEnd>p\.?m))(?!\p{L}))`;
// "|)", not ")?": JavaScript drops what a lookahead alone captured in an
// optional group
const SAID = new RegExp(
  String.raw`(?<![\p{L}\d.,:/])(?<h>\d{1,2})(?:(?<sep>[:.])(?<m>\d{2}))?(?![\d:])(?:${UNIT}|${RANGE}|)`,
  "gu"
);
/** A line's or a house's number, no range's start: "Linie 4 – 17:05 Uhr". */
const NUMBER_BEFORE =
  /(?:linien?|line|tram|bus|bahn|nr\.?|nummer|no\.?)\s*(?:\d+\s*(?:,|und|and)\s*)*$/iu;
/** A ratio, not a time: "im Maßstab 1:50". */
const RATIO_BEFORE = /(?:maßstab|verhältnis|scale|ratio)[\p{L}\s]*$/iu;

type Said = Partial<
  Record<
    "am" | "h" | "late" | "m" | "pm" | "pmEnd" | "sep" | "uhr" | "uhrEnd",
    string
  >
>;

/** The hour on the 24-hour clock. */
function hourOf(g: Said): number {
  const h = Number(g.h);
  const half = g.pm ?? g.pmEnd;
  if (half !== undefined && h <= 12) {
    return (h % 12) + 12;
  }
  return g.am !== undefined && h === 12 ? 0 : h;
}

/** A match as a time; null for a mere number, a ratio, no time a clock has. */
function timeOf(g: Said, before: string): SaidTime | null {
  const unit = g.uhr ?? g.pm ?? g.am ?? g.uhrEnd ?? g.pmEnd;
  const bare = unit === undefined;
  if (bare && (g.sep !== ":" || RATIO_BEFORE.test(before))) {
    return null;
  }
  const startsRange = g.uhrEnd !== undefined || g.pmEnd !== undefined;
  if (startsRange && g.m === undefined && NUMBER_BEFORE.test(before)) {
    return null;
  }
  const minutes = g.m ?? g.late;
  const at = hourOf(g) * 60 + Number(minutes ?? 0);
  return Number(minutes ?? 0) < 60 && at <= DAY_MIN
    ? { at, hourOnly: minutes === undefined }
    : null;
}

/** The times of day a text states, and the text with them blanked, so
 *  nothing reads their figures a second time. */
export function saidTimes(text: string): { rest: string; times: SaidTime[] } {
  const times: SaidTime[] = [];
  let rest = text;
  for (const m of text.matchAll(SAID)) {
    const time = timeOf(m.groups ?? {}, text.slice(0, m.index));
    if (time) {
      times.push(time);
      const end = m.index + m[0].length;
      rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(end);
    }
  }
  return { rest, times };
}

/** How far a known time (minutes after midnight) lies from a stated one,
 *  round midnight too; null when it does not stand for it: it must match,
 *  but where `roughly` a full hour holds for half an hour either side. */
export function timeGap(
  said: SaidTime,
  known: number,
  roughly: boolean
): number | null {
  const apart = Math.abs(said.at - known) % DAY_MIN;
  const gap = Math.min(apart, DAY_MIN - apart);
  return gap <= (roughly && said.hourOnly ? HOUR_SLACK : 0) ? gap : null;
}
