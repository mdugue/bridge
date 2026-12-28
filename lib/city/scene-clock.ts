/**
 * A change of the scene's time in the city's clock, and whether a clock
 * or a calendar has it. Free of zod and the chat's tools: the Stadtansicht
 * (city-view-model.ts) reads its `setTime` with it on the page's first
 * load, and the server checks a `bediene` step with the same rule.
 */

/** A change of the scene's time: what it leaves out stays. */
export interface TimeChange {
  /** YYYY-MM-DD */
  datum?: string;
  /** HH:MM */
  uhrzeit?: string;
}

const HH_MM = /^(?<h>\d{2}):(?<m>\d{2})$/u;
const YYYY_MM_DD = /^(?<y>\d{4})-(?<mo>\d{2})-(?<d>\d{2})$/u;

function realClock(text: string): boolean {
  const g = HH_MM.exec(text)?.groups;
  return g !== undefined && Number(g.h) < 24 && Number(g.m) < 60;
}

function realDay(text: string): boolean {
  const g = YYYY_MM_DD.exec(text)?.groups;
  if (!g) {
    return false;
  }
  const [y, mo, d] = [Number(g.y), Number(g.mo), Number(g.d)];
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= days[mo - 1];
}

/** What the model hears for a change that sets nothing, or a time no clock
 *  or calendar has (25:00, 2026-02-31); null for a good one. 24:00 is good:
 *  the day's last minute. The first century is refused, and the year 100
 *  with it, which an offset can tip back into it: `Date` reads those years
 *  as 19xx. */
export function timeProblem({ datum, uhrzeit }: TimeChange): string | null {
  if (!(uhrzeit || datum)) {
    return "Gib eine Uhrzeit oder ein Datum an.";
  }
  if (uhrzeit && uhrzeit !== "24:00" && !realClock(uhrzeit)) {
    return "Diese Uhrzeit gibt es nicht.";
  }
  if (!datum) {
    return null;
  }
  if (!realDay(datum)) {
    return "Dieses Datum gibt es nicht.";
  }
  return datum < "0101" ? "So weit reicht die Szenenzeit nicht zurück." : null;
}
