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

test("the passes build one at a time, after the load screen, frames apart", () => {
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
});
