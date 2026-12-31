/**
 * What a touch means, as pure rules for touch-controls.ts: whether a tap
 * completes a double one, and whether two fingers tilt the view or zoom
 * and turn it. No THREE, no DOM.
 */

export interface TapSample {
  timeMs: number;
  x: number;
  y: number;
}

/** A tap waits this long for a second one before it counts (ms). */
export const DOUBLE_TAP_MAX_DELAY_MS = 300;
const DOUBLE_TAP_MAX_DIST_PX = 40;

/** True when `next` completes a double tap started by `prev`. */
export function isDoubleTap(prev: TapSample | null, next: TapSample): boolean {
  if (!prev) {
    return false;
  }
  return (
    next.timeMs - prev.timeMs <= DOUBLE_TAP_MAX_DELAY_MS &&
    Math.hypot(next.x - prev.x, next.y - prev.y) <= DOUBLE_TAP_MAX_DIST_PX
  );
}

/** What two fingers have done since they came down. */
export interface PairSoFar {
  /** CSS px their middle moved up (< 0) or down */
  rise: number;
  /** ln(distance / distance at the start) */
  spread: number;
  /** rad they turned */
  twist: number;
}

/** `tilt`: both move up or down together; `zoom`: they spread or turn. */
export type PairIntent = "tilt" | "zoom";

/** Both fingers up or down this far (px), with this little spread (ln
 *  ratio) and twist (rad), tilt… */
const TILT_RISE_PX = 14;
const TILT_MAX_SPREAD = 0.1;
const TILT_MAX_TWIST = 0.14;
/** …and either of these is a zoom or a turn. */
const ZOOM_SPREAD = 0.07;
const ZOOM_TWIST = 0.14;

/**
 * What two fingers mean, null while it is open: a pinch never quite keeps
 * its middle, so a gesture is one or the other from its first clear sign
 * to its end.
 */
export function pairIntent(so: PairSoFar): PairIntent | null {
  const spread = Math.abs(so.spread);
  const twist = Math.abs(so.twist);
  if (
    Math.abs(so.rise) > TILT_RISE_PX &&
    spread < TILT_MAX_SPREAD &&
    twist < TILT_MAX_TWIST
  ) {
    return "tilt";
  }
  return spread > ZOOM_SPREAD || twist > ZOOM_TWIST ? "zoom" : null;
}
