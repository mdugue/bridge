/**
 * What the mouse points at, said quietly (ADR 0071): the building a click
 * would ask about gets a thin, faint outline once the pointer has settled
 * on it, and loses it as softly. Kept calm on purpose:
 *
 * - it waits: a pointer on its way across the roofs lights nothing;
 * - one at a time: the old outline is gone before the next one comes;
 * - only while the view stands and no hand drags it;
 * - never beside a selection, whose outline is the only one then.
 *
 * It asks only tiles whose BVH is built, ten times a second at most, and
 * nothing at all while the pointer rests. A touch screen has no pointer to
 * settle, so there it costs nothing. The scene draws the outline
 * (selection-outline.ts) and says what is under a point (create-app.ts).
 */

export interface HoverHit {
  /** what is hit: the same for every point on the same thing */
  key: string;
  /** puts the outline round it (still unseen) */
  outline: () => void;
}

export interface HoverMarkDeps {
  /** the thing under a screen point (NDC), or null */
  hitAt: (at: { x: number; y: number }) => HoverHit | null;
  /** how much of the outline shows, 0…1 */
  shade: (share: number) => void;
  /** takes the outline away */
  clear: () => void;
}

export interface HoverMark {
  /** the pointer's place (NDC); null off the canvas or with a button down */
  point: (at: { x: number; y: number } | null) => void;
  /** ten times a second; `free`: the view stands and nothing is picked */
  tick: (free: boolean) => void;
  /** each frame, `dt` s on; true while it fades and wants frames */
  frame: (dt: number) => boolean;
  /** something was picked: the outline is its own from here on */
  yield: () => void;
  /** what it goes round is gone: so is the outline, at once */
  forget: () => void;
}

/** Ticks on one thing before it is outlined (a tenth of a second each). */
const SETTLE_TICKS = 2;
/** s, from nothing to the whole of it, and back. */
const FADE_IN_S = 0.24;
const FADE_OUT_S = 0.16;

export function createHoverMark(deps: HoverMarkDeps): HoverMark {
  let at: { x: number; y: number } | null = null;
  /** the pointer moved, or the view did, since the last answer */
  let stale = true;
  let hit: HoverHit | null = null;
  let settled = 0;
  /** the key of what the outline goes round now */
  let outlined: string | null = null;
  let share = 0;

  const drop = () => {
    hit = null;
    settled = 0;
    stale = true;
  };
  const reset = () => {
    outlined = null;
    share = 0;
    drop();
  };
  const wanted = () =>
    outlined !== null && hit?.key === outlined && settled >= SETTLE_TICKS;

  return {
    point: (next) => {
      at = next;
      stale = true;
    },
    tick: (free) => {
      if (!(free && at)) {
        drop();
        return;
      }
      if (stale) {
        const next = deps.hitAt(at);
        settled = next && next.key === hit?.key ? settled : 0;
        hit = next;
        stale = false;
      }
      settled += 1;
      if (hit && settled >= SETTLE_TICKS && outlined === null) {
        outlined = hit.key;
        hit.outline();
      }
    },
    frame: (dt) => {
      if (outlined === null) {
        return false;
      }
      const on = wanted();
      if (on && share === 1) {
        return false;
      }
      share = on
        ? Math.min(1, share + dt / FADE_IN_S)
        : Math.max(0, share - dt / FADE_OUT_S);
      // eased at both ends: it neither pops up nor cuts off
      deps.shade(share * share * (3 - 2 * share));
      if (!on && share === 0) {
        outlined = null;
        deps.clear();
      }
      return true;
    },
    yield: reset,
    forget: () => {
      if (outlined !== null) {
        deps.clear();
      }
      reset();
    },
  };
}
