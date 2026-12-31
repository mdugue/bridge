/** What the rail's compass shows of a heading (scene-rail.tsx). */
import { wrapDeg } from "./model-view";

const SHORT = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"] as const;

/** The compass point under the needle: "NO" (compass.ts says it in full). */
export function windShort(headingDeg: number): string {
  return SHORT[Math.round(wrapDeg(headingDeg) / 45) % 8];
}

/** Degrees from `from` to `to` the short way round, in [−180, 180). */
export function shortestTurnDeg(from: number, to: number): number {
  return wrapDeg(to - from + 180) - 180;
}
