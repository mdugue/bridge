import { expect, test } from "bun:test";
import type { RenderTarget } from "three/webgpu";
import {
  createWarmUp,
  WARM_GAP_FRAMES,
  WARM_GAP_MS,
  WARM_HOLD_MS,
  WARM_LEAD_MS,
  WARM_MOVING_GAP_MS,
} from "./post-warmup";

test("the passes build one at a time, after the load screen, frames apart", async () => {
  let now = 0;
  // reason: only its identity is read
  const pixel = {} as RenderTarget;
  let target: RenderTarget | null = null;
  const drawn: string[] = [];
  const pass = (name: string, canvas = false) => ({
    canvas,
    pipeline: {
      render: () => {
        drawn.push(`${name}:${target === pixel ? "pixel" : "canvas"}`);
      },
    },
  });
  const warm = createWarmUp(
    {
      getRenderTarget: () => target,
      setRenderTarget: (next) => {
        target = next;
      },
    },
    pixel,
    () => now
  );
  const frames = (count: number, ms: number, moving = false) => {
    for (let i = 0; i < count; i += 1) {
      now += ms;
      warm.next(moving);
    }
  };
  let finished = false;
  warm.push(pass("shadows"), {
    ...pass("finish", true),
    done: () => {
      finished = true;
    },
  });
  frames(200, 16);
  expect(drawn).toEqual([]);
  warm.start();
  frames(1, WARM_LEAD_MS - 1);
  expect(drawn).toEqual([]);
  frames(1, 1);
  expect(drawn).toEqual(["shadows:pixel"]);
  frames(WARM_GAP_FRAMES - 1, 16);
  expect(finished).toBe(false);
  frames(1, 16);
  expect(drawn).toEqual(["shadows:pixel", "finish:canvas"]);
  expect(finished).toBe(true);
  expect(target).toBeNull();
  // a slow machine's frame is a gap of its own
  warm.push(pass("lens"));
  frames(1, WARM_GAP_MS);
  expect(drawn).toHaveLength(3);
  // a walk holds the next one back, though not for good
  warm.push(pass("motion"));
  frames(1, WARM_GAP_MS, true);
  expect(drawn).toHaveLength(3);
  warm.push(pass("late"));
  frames(1, WARM_HOLD_MS, true);
  expect(drawn).toHaveLength(4);
  // and a long one meets them far apart
  frames(WARM_GAP_FRAMES, WARM_GAP_MS, true);
  expect(drawn).toHaveLength(4);
  frames(1, WARM_MOVING_GAP_MS, true);
  expect(drawn).toHaveLength(5);
  // who waits for the last one is not held up by a walk
  warm.push(pass("style"), pass("its swap"));
  let through = false;
  const waited = (async () => {
    await warm.finished(new AbortController().signal);
    through = true;
  })();
  frames(1, WARM_GAP_MS, true);
  await Promise.resolve();
  expect(through).toBe(false);
  frames(1, WARM_GAP_MS, true);
  await waited;
  expect(drawn).toHaveLength(7);
  // and with none left there is nothing to wait for
  await warm.finished(new AbortController().signal);
  // who waits no longer lets a walk hold the steps back again
  warm.push(pass("taken back"));
  const run = new AbortController();
  const brokenOff = warm.finished(run.signal);
  run.abort();
  await brokenOff;
  frames(1, WARM_GAP_MS, true);
  expect(drawn).toHaveLength(7);
});
