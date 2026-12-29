/** A drawn frame's times, and the render resolution they allow. */
import { GPUTimer } from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";
import type { FramePace } from "@/lib/city/frame-pace";
import { createFrameTiming } from "@/lib/city/frame-timing";
import type { FrameTiming } from "@/lib/city/frame-timing";
import {
  createResolutionScale,
  resolutionTargetsFor,
} from "@/lib/city/resolution-scale";

/** How often a frame's GPU time is taken (ms): a few per beat. */
const GPU_TIME_READ_MS = 250;
/**
 * three r188's timer spans a frame's first pass to its last, the GPU's
 * waits for the next `render()`'s commands included. Within this much of
 * the render call's own time, the GPU kept pace with the thread feeding
 * it, and the span is only an upper bound of its own time.
 */
const PACED_SPAN = 1.25;

export interface FrameMeterContext {
  renderer: WebGPURenderer;
  tier: "desktop" | "mobile";
  /** the render resolution follows the frame rate (not in the lite
   *  profile: the tests' fixed half resolution) */
  scales: boolean;
  /** the GPU's time is taken with three's timer (`GPUTimer`, timestamp
   *  queries where the adapter has them) */
  timesGpu: boolean;
  /** the pixel ratio the tier draws at, before any scaling */
  basePixelRatio: number;
  pace?: Pick<FramePace, "heldBefore">;
  /** the renderer's pixel ratio changed: the screen targets follow */
  resized: () => void;
  /** the resolution stepped: for the crash trail */
  note: (step: string) => void;
}

/** What a drawn frame tells the meter. */
export interface MeteredFrame {
  /** the animation frame's time (ms) */
  time: number;
  /** when its callback began, its render call began and ended (ms) */
  cpuStart: number;
  renderStart: number;
  renderEnd: number;
  /** a picture export draws: its frames are not the scene's, and it draws
   *  at full resolution */
  exporting: boolean;
  /** the scene stood still in the frame before */
  still: boolean;
}

/**
 * The frame loop's meter, one of its owners (create-app.ts `frame`): where
 * each frame's time goes (lib/city/frame-timing.ts, for the heartbeat), the
 * GPU's time of a frame a few times a second, and the render's resolution
 * as the frame rate allows (lib/city/resolution-scale.ts): fewer pixels
 * while a GPU-bound page cannot hold its tier's rate, the browser scaling
 * the canvas up.
 */
export interface FrameMeter {
  /** right before a frame's render (at `now`, the clock `drawn`'s times
   *  are on): a frame whose GPU time is due is timed */
  rendering: (now: number) => void;
  /** after a frame's render */
  drawn: (frame: MeteredFrame) => void;
  /** the loop held a frame back (the e2e hold): the gap to the next one
   *  drawn is no measure of the display */
  held: () => void;
  /** the times since the last take (the heartbeat's) */
  timing: Pick<FrameTiming, "take">;
}

export function createFrameMeter(ctx: FrameMeterContext): FrameMeter {
  const { renderer } = ctx;
  const frameTiming = createFrameTiming();
  const resolution = ctx.scales
    ? createResolutionScale(resolutionTargetsFor(ctx.tier))
    : null;
  let gpuReadDue = 0;
  // A frame due is timed from its first pass to its last (three r188's
  // `GPUTimer`; frames in between write no timestamps at all), one at a
  // time: a slow GPU's answer is waited for.
  const timer = ctx.timesGpu ? new GPUTimer(renderer) : null;
  let gpu: "idle" | "timing" | "reading" = "idle";
  let timedFrom = 0;
  let lastDrawnAt: number | undefined;

  const beginGpuTime = (now: number) => {
    if (!timer || gpu !== "idle" || now < gpuReadDue) {
      return;
    }
    timer.begin();
    gpu = "timing";
    timedFrom = now;
  };

  const endGpuTime = (now: number) => {
    if (!timer || gpu !== "timing") {
      return;
    }
    gpu = "reading";
    gpuReadDue = now + GPU_TIME_READ_MS;
    const renderMs = now - timedFrom;
    void timer
      .end()
      .then((result) => {
        // null where the backend cannot time; 0 for a frame with no pass
        if (result && result.delta > 0) {
          frameTiming.gpu(result.delta);
          resolution?.gpu(result.delta, result.delta <= renderMs * PACED_SPAN);
        }
        return null;
      })
      .catch(() => {
        // a read that failed: the next one is due soon
      })
      .finally(() => {
        gpu = "idle";
      });
  };

  const rescale = (frame: MeteredFrame) => {
    if (!resolution) {
      return;
    }
    if (frame.exporting) {
      resolution.reset();
      return;
    }
    const changed = resolution.update(frame.time, frame.still);
    const ratio = ctx.basePixelRatio * resolution.scale();
    if (renderer.getPixelRatio() !== ratio) {
      renderer.setPixelRatio(ratio);
      ctx.resized();
    }
    if (changed !== undefined) {
      ctx.note(String(changed));
    }
  };

  return {
    rendering: beginGpuTime,
    // The frame's callback from `cpuStart`, the render call, and the
    // interval since the frame before — none across frames the pace or the
    // e2e hold kept back.
    drawn: (frame) => {
      const { time, cpuStart, renderStart, renderEnd } = frame;
      const gap = lastDrawnAt === undefined || ctx.pace?.heldBefore() === true;
      const interval = gap ? undefined : time - (lastDrawnAt ?? time);
      frameTiming.frame(
        renderEnd - cpuStart,
        renderEnd - renderStart,
        interval
      );
      if (interval !== undefined) {
        resolution?.frame(interval, renderEnd - cpuStart);
      }
      rescale(frame);
      lastDrawnAt = time;
      endGpuTime(renderEnd);
    },
    held: () => {
      lastDrawnAt = undefined;
    },
    timing: frameTiming,
  };
}
