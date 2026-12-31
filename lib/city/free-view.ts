/**
 * The part of the picture the HUD leaves free (Regie statt Chat, A1):
 * the largest rectangle of the screen no panel covers, from the panels'
 * NDC boxes the page measures (`setCovers`), and the turn of a vantage
 * that puts its aim into that rectangle's middle instead of the screen's.
 * A framing fits the places into the free rectangle's shape
 * (`frameTargets`' `free`), then `aimInto` turns the eye about itself so
 * the places stand there. Pure.
 */
import { clamp } from "./math";
import { wrapDeg } from "./model-view";
import type { ViewpointGeometry } from "./site";

/** A rectangle of the screen in NDC: x0 < x1, y0 < y1, each in −1…1. */
export interface FreeRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The whole screen. */
export const WHOLE: FreeRect = { x0: -1, x1: 1, y0: -1, y1: 1 };

/** A panel smaller than this share of the screen is a button, not a
 *  cover: the places may stand beside it. */
const SMALL_COVER = 0.03;
/** A free rectangle narrower or lower than this share of the screen is
 *  no picture: the whole screen it is, and the panels cover what they do. */
const LEAST_SIDE = 0.35;

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

/** The largest rectangle of the screen that none of `covers` (NDC boxes
 *  [x0, y0, x1, y1]) overlaps; the whole screen where that is too small. */
export function freeRect(
  covers: readonly (readonly [number, number, number, number])[]
): FreeRect {
  const boxes = covers
    .map(([a, b, c, d]) => ({
      x0: clamp(Math.min(a, c), -1, 1),
      x1: clamp(Math.max(a, c), -1, 1),
      y0: clamp(Math.min(b, d), -1, 1),
      y1: clamp(Math.max(b, d), -1, 1),
    }))
    .filter((r) => ((r.x1 - r.x0) * (r.y1 - r.y0)) / 4 >= SMALL_COVER);
  if (boxes.length === 0) {
    return WHOLE;
  }
  const xs = edges(boxes.flatMap((r) => [r.x0, r.x1]));
  const ys = edges(boxes.flatMap((r) => [r.y0, r.y1]));
  let best: FreeRect | null = null;
  let area = 0;
  for (let i = 0; i < xs.length; i += 1) {
    for (let j = i + 1; j < xs.length; j += 1) {
      for (let k = 0; k < ys.length; k += 1) {
        for (let l = k + 1; l < ys.length; l += 1) {
          const r = { x0: xs[i], x1: xs[j], y0: ys[k], y1: ys[l] };
          const a = (r.x1 - r.x0) * (r.y1 - r.y0);
          if (a > area && !boxes.some((b) => overlaps(r, b))) {
            best = r;
            area = a;
          }
        }
      }
    }
  }
  if (
    !best ||
    (best.x1 - best.x0) / 2 < LEAST_SIDE ||
    (best.y1 - best.y0) / 2 < LEAST_SIDE
  ) {
    return WHOLE;
  }
  return best;
}

/** Where a view looks (°), and its lens's vertical opening. */
type Aim = Pick<ViewpointGeometry, "fov" | "headingDeg" | "pitchDeg">;

/**
 * The heading and pitch (°) of `view` (whose aim lies on its axis) turned
 * about its eye so the aim stands in the middle of `free` on a screen of
 * `aspect`, through a lens of the view's vertical opening.
 */
export function aimClear(
  view: Aim,
  free: FreeRect,
  aspect: number
): { headingDeg: number; pitchDeg: number } {
  const cx = (free.x0 + free.x1) / 2;
  const cy = (free.y0 + free.y1) / 2;
  const tanV = Math.tan(((view.fov ?? 60) / 2) * RAD);
  // turning right moves the picture left: the aim left of the middle
  // wants the eye turned right; looking lower lifts the aim
  const turn = Math.atan(cx * tanV * aspect) * DEG;
  const tilt = Math.atan(cy * tanV) * DEG;
  const heading = wrapDeg((view.headingDeg ?? 0) - turn);
  const pitch = Math.max(-89, Math.min(60, (view.pitchDeg ?? 0) - tilt));
  return {
    headingDeg: Math.round(heading * 10) / 10,
    pitchDeg: Math.round(pitch * 10) / 10,
  };
}

/** `view` turned so (`aimClear`); as it is where nothing covers it. */
export function aimInto(
  view: ViewpointGeometry,
  free: FreeRect,
  aspect: number
): ViewpointGeometry {
  const cx = (free.x0 + free.x1) / 2;
  const cy = (free.y0 + free.y1) / 2;
  return Math.abs(cx) < 1e-3 && Math.abs(cy) < 1e-3
    ? view
    : { ...view, ...aimClear(view, free, aspect) };
}

/** The lens's half-openings a framing fits into: the screen's, narrowed
 *  to the free rectangle. */
export function freeShare(free: FreeRect | undefined): {
  across: number;
  up: number;
} {
  const r = free ?? WHOLE;
  return { across: (r.x1 - r.x0) / 2, up: (r.y1 - r.y0) / 2 };
}

function edges(values: readonly number[]): number[] {
  return [...new Set([-1, 1, ...values])].sort((a, b) => a - b);
}

function overlaps(a: FreeRect, b: FreeRect): boolean {
  const eps = 1e-6;
  return (
    a.x0 < b.x1 - eps &&
    b.x0 < a.x1 - eps &&
    a.y0 < b.y1 - eps &&
    b.y0 < a.y1 - eps
  );
}
