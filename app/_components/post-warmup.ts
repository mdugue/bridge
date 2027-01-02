/**
 * Builds the post passes one at a time, under the frames that do not show
 * them yet (post-stack.ts).
 *
 * A pipeline builds its graph on its first render, inside the frame, and on
 * a visit with an empty shader cache the GPU process makes its programs one
 * by one while the page and the scene stand: the thirteen of the pastel
 * frame held an M1 Max up for 2.4 s, the load screen over them. So each is
 * a step, rendered once, with some frames between two of them, and the
 * first a moment after `start`, when the load screen has gone.
 */
import type { RenderPipeline, RenderTarget } from "three/webgpu";

/** What the warm-up draws with. */
interface WarmRenderer {
  getRenderTarget: () => RenderTarget | null;
  setRenderTarget: (target: RenderTarget | null) => void;
}

/** One build. */
export interface WarmStep {
  pipeline: Pick<RenderPipeline, "render">;
  /** drawn to the canvas, whose render context the pixel does not share,
   *  under the frame that overdraws it */
  canvas?: boolean;
  /** its programs are there */
  done?: () => void;
}

/** From `start` to the first step (ms): the load screen's fade. */
export const WARM_LEAD_MS = 1000;
/** Between two steps: this many frames, so a machine whose shader cache is
 *  filled is through in a second... */
export const WARM_GAP_FRAMES = 4;
/** ...or this long (ms), where a frame takes long itself. */
export const WARM_GAP_MS = 400;
/** How long a moving camera holds the steps back (ms): a step can take a
 *  third of a second on a first visit, which a walk shows and a still
 *  picture does not. */
export const WARM_HOLD_MS = 30_000;
/** ...and from then on, still moving: this long between two (ms). */
export const WARM_MOVING_GAP_MS = 3000;

export interface WarmUp {
  push: (...steps: WarmStep[]) => void;
  /** from now on `next` takes its steps */
  start: () => void;
  /** once a frame: the next step, if its turn has come (`moving`: the
   *  camera is) */
  next: (moving: boolean) => void;
  /** resolves once no step is left, or with `signal`; while it is waited
   *  for, a moving camera holds the steps back no longer */
  finished: (signal: AbortSignal) => Promise<void>;
}

export function createWarmUp(
  renderer: WarmRenderer,
  /** one pixel with the attachments the steps' frames draw into */
  pixel: RenderTarget,
  clock = () => performance.now()
): WarmUp {
  const steps: WarmStep[] = [];
  let startAt = Number.POSITIVE_INFINITY;
  let frames = 0;
  let last = 0;
  // who waits for the last step (`finished`)
  const waiting = new Set<() => void>();
  return {
    push: (...more) => {
      steps.push(...more);
    },
    start: () => {
      startAt = Math.min(startAt, clock() + WARM_LEAD_MS);
    },
    next: (moving) => {
      frames += 1;
      const now = clock();
      const due =
        moving && waiting.size === 0
          ? now >= startAt + WARM_HOLD_MS && now - last >= WARM_MOVING_GAP_MS
          : now >= startAt &&
            (frames >= WARM_GAP_FRAMES || now - last >= WARM_GAP_MS);
      const step = due ? steps.shift() : undefined;
      if (!step) {
        return;
      }
      frames = 0;
      last = now;
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(step.canvas ? null : pixel);
        step.pipeline.render();
      } finally {
        renderer.setRenderTarget(previous);
      }
      step.done?.();
      if (steps.length === 0) {
        for (const resolve of waiting) {
          resolve();
        }
        waiting.clear();
      }
    },
    finished: async (signal) => {
      if (steps.length > 0 && !signal.aborted) {
        await new Promise<void>((resolve) => {
          waiting.add(resolve);
          signal.addEventListener("abort", () => {
            waiting.delete(resolve);
            resolve();
          });
        });
      }
    },
  };
}
