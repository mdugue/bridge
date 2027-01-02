/**
 * The city's clock: what an instant reads in the city's time zone, and
 * the instant a change of the scene's time (scene-clock.ts) makes of the
 * current one, whichever clock the visitor's device keeps.
 */
import { SITE_ZONE, zonedTime } from "./bike-counts";
import type { TimeChange } from "./scene-clock";

const CITY_CLOCK = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: SITE_ZONE,
});

/** The calendar date (YYYY-MM-DD) and time of day (HH:MM) an instant reads
 *  on the city's clock. */
export function cityClock(at: Date): { datum: string; uhrzeit: string } {
  const part = Object.fromEntries(
    CITY_CLOCK.formatToParts(at).map((p) => [p.type, p.value])
  );
  return {
    datum: `${part.year.padStart(4, "0")}-${part.month}-${part.day}`,
    uhrzeit: `${part.hour}:${part.minute}`,
  };
}

/** What the city's clock reads at an instant, as one word
 *  ("2026-07-18T14:00"). */
export function cityStamp(at: Date): string {
  const { datum, uhrzeit } = cityClock(at);
  return `${datum}T${uhrzeit}`;
}

/** A reading of the city's clock as a date whose own local fields it is,
 *  whatever zone the machine keeps: for what asks a date its hour and
 *  weekday (tram-timetable.ts, traffic-hours.ts). Null for no reading. */
export function wallClock(stamp: string): Date | null {
  const g =
    /^(?<y>\d{4})-(?<mo>\d{2})-(?<d>\d{2})T(?<h>\d{2}):(?<mi>\d{2})$/u.exec(
      stamp
    )?.groups;
  if (!g) {
    return null;
  }
  const at = new Date(2000, 0, 1, Number(g.h), Number(g.mi));
  at.setFullYear(Number(g.y), Number(g.mo) - 1, Number(g.d));
  return at;
}

/**
 * The instant `now` becomes under a change, in the city's clock, whichever
 * clock the visitor's device keeps: the sun stands over the city. What the
 * change leaves out stays as the city's clock reads it now; 24:00 is the
 * day's last minute, not the next day.
 */
export function instantAt(now: Date, change: TimeChange): Date {
  const clock = cityClock(now);
  const [y, mo, d] = (change.datum ?? clock.datum).split("-").map(Number);
  const asked = change.uhrzeit === "24:00" ? "23:59" : change.uhrzeit;
  const [h, mi] = (asked ?? clock.uhrzeit).split(":").map(Number);
  return zonedTime([y, mo, d, h, mi, 0], SITE_ZONE);
}
