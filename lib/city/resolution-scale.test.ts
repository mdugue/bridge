import { describe, expect, test } from "bun:test";
import {
  createResolutionScale,
  resolutionTargetsFor,
  SCALE_STEPS,
  WINDOW_MS,
} from "./resolution-scale";
import type { ResolutionScale } from "./resolution-scale";

const DESKTOP = resolutionTargetsFor("desktop");

interface Load {
  /** the main thread's time per frame (ms) */
  cpuMs: number;
  /** the GPU's time per frame at full resolution (ms): it scales by pixels */
  gpuMs: number;
  /** whether the GPU's times are read back (not on Safari) */
  timed?: boolean;
  /** the time read back instead of the GPU's own (ms), and that it is
   *  paced by the main thread: a span that counts the GPU's waits */
  pacedSpanMs?: number;
  /** a frame rate cap (ms per frame), as a 30 Hz Low Power Mode */
  capMs?: number;
}

/**
 * Runs `windows` windows of a scene under `load` from `start`: each frame
 * as slow as its main thread, its GPU at the current scale, a 60 Hz
 * display and any cap allow. Returns the scales it switched to and where
 * the clock ended.
 */
function run(
  rs: ResolutionScale,
  start: number,
  windows: number,
  load: Load
): { changes: number[]; end: number } {
  const changes: number[] = [];
  let now = start;
  const end = start + windows * WINDOW_MS;
  while (now < end) {
    const gpu = load.gpuMs * rs.scale() ** 2;
    const interval = Math.max(16.7, load.capMs ?? 0, load.cpuMs, gpu);
    now += interval;
    rs.frame(interval, load.cpuMs);
    if (load.timed) {
      rs.gpu(load.pacedSpanMs ?? gpu, load.pacedSpanMs !== undefined);
    }
    const scale = rs.update(now);
    if (scale !== undefined) {
      changes.push(scale);
    }
  }
  return { changes, end: now };
}

describe("resolution scale", () => {
  test("keeps full resolution while the frame rate holds", () => {
    const rs = createResolutionScale(DESKTOP);
    expect(run(rs, 0, 10, { cpuMs: 6, gpuMs: 15 }).changes).toEqual([]);
    expect(rs.scale()).toBe(1);
  });

  test("steps down a GPU-bound page until it holds its rate", () => {
    const rs = createResolutionScale(DESKTOP);
    // 30 ms of GPU at full resolution: 21.7 at 0.85 (still slow), 15.6 at 0.72
    const { changes } = run(rs, 0, 12, { cpuMs: 8, gpuMs: 30 });
    expect(changes).toEqual([SCALE_STEPS[1], SCALE_STEPS[2]]);
    expect(rs.scale()).toBe(SCALE_STEPS[2]);
  });

  test("never steps past the tier's coarsest step", () => {
    const phone = createResolutionScale(resolutionTargetsFor("mobile"));
    run(phone, 0, 30, { cpuMs: 8, gpuMs: 100 });
    expect(phone.scale()).toBe(SCALE_STEPS[2]);
  });

  test("leaves a page held up by its main thread alone", () => {
    const rs = createResolutionScale(DESKTOP);
    expect(run(rs, 0, 10, { cpuMs: 28, gpuMs: 30 }).changes).toEqual([]);
  });

  test("takes back a step that gained nothing (a capped frame rate)", () => {
    const rs = createResolutionScale(DESKTOP);
    // 30 fps whatever the pixels: down once, back, then left alone for 30 s
    const capped = { cpuMs: 8, gpuMs: 12, capMs: 33.3 };
    const { changes } = run(rs, 0, 25, capped);
    expect(changes).toEqual([SCALE_STEPS[1], 1]);
    expect(rs.scale()).toBe(1);
  });

  test("decides even at a few frames a second", () => {
    const rs = createResolutionScale(DESKTOP);
    run(rs, 0, 6, { cpuMs: 8, gpuMs: 150 });
    expect(rs.scale()).toBeLessThan(1);
  });

  test("ignores a lone long frame (medians)", () => {
    const rs = createResolutionScale(DESKTOP);
    let now = 0;
    for (let i = 0; i < 200; i += 1) {
      const dt = i % 50 === 0 ? 400 : 16.7;
      now += dt;
      rs.frame(dt, 5);
      expect(rs.update(now)).toBeUndefined();
    }
  });

  test("steps back up where the GPU's time says the finer step fits", () => {
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24, timed: true });
    expect(down.changes).toEqual([SCALE_STEPS[1]]);
    // the scene got lighter: not at once (held 4 s), then after two windows
    const up = run(rs, down.end, 8, { cpuMs: 6, gpuMs: 8, timed: true });
    expect(up.changes).toEqual([1]);
  });

  test("holds a step the GPU's time says would not fit", () => {
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24, timed: true });
    expect(rs.scale()).toBe(SCALE_STEPS[1]);
    // 17.3 ms at 0.85, 24 at 1: above 75 % of the 20 ms floor
    expect(
      run(rs, down.end, 30, { cpuMs: 6, gpuMs: 24, timed: true }).changes
    ).toEqual([]);
  });

  test("a span paced by the main thread does not hold a step", () => {
    const light = { cpuMs: 6, gpuMs: 8, timed: true, pacedSpanMs: 18 };
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24, timed: true });
    expect(rs.scale()).toBe(SCALE_STEPS[1]);
    // 18 ms read back would not fit, but it only bounds the GPU's 8 ms:
    // as without GPU times, a tentative step up after a calm stretch
    expect(run(rs, down.end, 14, light).changes).toEqual([1]);
    // the same 18 ms as the GPU's own time holds the step
    const held = createResolutionScale(DESKTOP);
    const heldDown = run(held, 0, 4, { cpuMs: 6, gpuMs: 24, timed: true });
    expect(
      run(held, heldDown.end, 14, { cpuMs: 6, gpuMs: 18, timed: true }).changes
    ).toEqual([]);
  });

  test("never steps up while the frame rate misses its floor", () => {
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24 });
    expect(rs.scale()).toBe(SCALE_STEPS[1]);
    // now the main thread holds it up (33 ms of JavaScript): no probe
    expect(run(rs, down.end, 30, { cpuMs: 33, gpuMs: 24 }).changes).toEqual([]);
  });

  test("without GPU times, probes up after a calm stretch and backs off", () => {
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24 });
    expect(rs.scale()).toBe(SCALE_STEPS[1]);
    // calm for 8 s: a tentative step up, too slow at full resolution, back
    const probe = run(rs, down.end, 14, { cpuMs: 6, gpuMs: 24 });
    expect(probe.changes).toEqual([1, SCALE_STEPS[1]]);
    // … and the next probe waits twice as long
    expect(run(rs, probe.end, 12, { cpuMs: 6, gpuMs: 24 }).changes).toEqual([]);
    const later = run(rs, probe.end + 12 * WINDOW_MS, 8, {
      cpuMs: 6,
      gpuMs: 24,
    });
    expect(later.changes).toEqual([1]);
  });

  test("decides nothing from an export's frames", () => {
    const rs = createResolutionScale(DESKTOP);
    let now = 0;
    for (let i = 0; i < 100; i += 1) {
      now += 100;
      rs.frame(100, 5);
      rs.reset();
      expect(rs.update(now)).toBeUndefined();
    }
  });
});

function still(
  rs: ResolutionScale,
  start: number,
  windows: number,
  gpu?: number,
  paced = false
) {
  const changes: number[] = [];
  let now = start;
  while (now < start + windows * WINDOW_MS) {
    now += 33.3;
    if (gpu !== undefined) {
      rs.gpu(gpu * rs.scale() ** 2, paced);
    }
    const scale = rs.update(now, true);
    if (scale !== undefined) {
      changes.push(scale);
    }
  }
  return changes;
}

describe("resolution scale, still", () => {
  /** windows of still-paced frames: only GPU times, no intervals */

  test("steps up where the GPU's time says it fits", () => {
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24, timed: true });
    expect(rs.scale()).toBe(SCALE_STEPS[1]);
    expect(still(rs, down.end, 8, 10)).toEqual([1]);
  });

  test("a step up while still is not judged as the step down's gain", () => {
    const rs = createResolutionScale(DESKTOP);
    // down at the second slow window, then still before it was judged
    const down = run(rs, 0, 3, { cpuMs: 6, gpuMs: 24, timed: true });
    expect(down.changes).toEqual([SCALE_STEPS[1]]);
    expect(still(rs, down.end, 8, 10)).toEqual([1]);
    // moving again, as slow as before the step down: a step down, never a
    // step "back" past the finest
    const moving = run(rs, down.end + 8 * WINDOW_MS, 4, {
      cpuMs: 6,
      gpuMs: 24,
      timed: true,
    });
    expect(rs.scale()).toBe(SCALE_STEPS[1]);
    expect(moving.changes).toEqual([SCALE_STEPS[1]]);
  });

  test("a paced span that would not fit holds its step", () => {
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24, timed: true });
    expect(still(rs, down.end, 60, 24, true)).toEqual([]);
    // one that fits steps up, as the GPU's own time would
    expect(still(rs, down.end + 60 * WINDOW_MS, 8, 10, true)).toEqual([1]);
  });

  test("holds its step without the GPU's time", () => {
    const rs = createResolutionScale(DESKTOP);
    const down = run(rs, 0, 4, { cpuMs: 6, gpuMs: 24 });
    expect(still(rs, down.end, 60)).toEqual([]);
    expect(rs.scale()).toBe(SCALE_STEPS[1]);
  });
});
