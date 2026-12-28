import { expect, test } from "bun:test";
import {
  createFrameWaiter,
  finished,
  inRuns,
  inSlices,
  onlyWhile,
  REST_SLICE_MS,
  SLICE_MS,
  setFrameWait,
  setSliceBudget,
} from "./build-steps";
import type { Steps } from "./build-steps";

function* counted(n: number, log: number[]): Steps<number> {
  for (let i = 0; i < n; i += 1) {
    log.push(i);
    yield;
  }
  return n;
}

test("finished runs every step at once", () => {
  const log: number[] = [];
  expect(finished(counted(4, log))).toBe(4);
  expect(log).toEqual([0, 1, 2, 3]);
});

test("inSlices gives the thread back once a slice has run its time", async () => {
  const log: number[] = [];
  // each step takes 3 "ms": a slice of 8 holds three
  let t = 0;
  const now = () => {
    t += 1;
    return t;
  };
  let pauses = 0;
  const steps = counted(9, log);
  const run = inSlices(steps, { sliceMs: 8, now });
  // the first slice ran before the first pause
  pauses = log.length;
  expect(pauses).toBeGreaterThan(0);
  expect(pauses).toBeLessThan(9);
  expect(await run).toBe(9);
  expect(log).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
});

test("inRuns calls the function per run and keeps the order", () => {
  const runs: number[][] = [];
  const out = finished(
    inRuns([1, 2, 3, 4, 5], 2, (run) => {
      runs.push(run);
      return run.map((v) => v * 10);
    })
  );
  expect(runs).toEqual([[1, 2], [3, 4], [5]]);
  expect(out).toEqual([10, 20, 30, 40, 50]);
});

test("onlyWhile stops where it is told and leaves the rest to another driver", () => {
  const log: number[] = [];
  const steps = counted(5, log);
  let go = true;
  const outer = onlyWhile(steps, () => go);
  outer.next();
  outer.next();
  expect(log).toEqual([0, 1]);
  go = false;
  expect(outer.next()).toEqual({ done: true, value: undefined });
  expect(finished(steps)).toBe(5);
  expect(log).toEqual([0, 1, 2, 3, 4]);
});

test("inSlices stops at the first pause after its signal fires", async () => {
  const log: number[] = [];
  const aborter = new AbortController();
  let t = 0;
  const run = inSlices(counted(100, log), {
    sliceMs: 2,
    now: () => {
      const now = t;
      t += 1;
      return now;
    },
    signal: aborter.signal,
  });
  aborter.abort();
  let thrown: unknown = null;
  try {
    await run;
  } catch (error) {
    thrown = error;
  }
  expect((thrown as Error).name).toBe("AbortError");
  expect(log.length).toBeLessThan(100);
});

// a clock that ticks 1 ms a read: the first slice holds as many steps
// as its budget has milliseconds
const firstSlice = async (ms: number, holdsMs?: number) => {
  setSliceBudget(ms, holdsMs);
  const log: number[] = [];
  let t = 0;
  const run = inSlices(counted(100, log), {
    now: () => {
      const now = t;
      t += 1;
      return now;
    },
  });
  const steps = log.length;
  await run;
  return steps;
};

test("inSlices takes the budget the scene set", async () => {
  const moving = await firstSlice(SLICE_MS);
  const resting = await firstSlice(REST_SLICE_MS);
  // a budget no frame renewed is gone: the short slices again
  const lapsed = await firstSlice(REST_SLICE_MS, -1);
  setSliceBudget(SLICE_MS);
  expect(moving).toBe(SLICE_MS);
  expect(resting).toBe(REST_SLICE_MS);
  expect(lapsed).toBe(SLICE_MS);
});

/** A few ms on, the microtasks and timers before it run. */
async function later(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 5);
  });
}

test("where the scene draws, the builds take their share of a frame, then wait for the next", async () => {
  let t = 0;
  const frames = createFrameWaiter({ maxMs: 60_000, now: () => t });
  // a frame every 100 ms that costs 20: the builds may take 60 after it
  frames.tick(20);
  t = 100;
  frames.tick(20);
  let done = false;
  t = 130;
  await frames.wait();
  t = 200;
  const waitFor = async () => {
    await frames.wait();
    done = true;
  };
  const waiting = waitFor();
  await later();
  expect(done).toBe(false);
  frames.tick(20);
  await waiting;
  expect(done).toBe(true);
});

test("a slice of a scene that draws runs after its frame", async () => {
  const frames = createFrameWaiter({ maxMs: 60_000 });
  setFrameWait(frames.wait);
  try {
    const log: number[] = [];
    let t = 0;
    const run = inSlices(counted(2, log), {
      now: () => {
        t += 10;
        return t;
      },
    });
    await later();
    // the first slice ran its time, and no frame was drawn yet
    expect(log).toEqual([0]);
    frames.tick();
    await later();
    expect(log).toEqual([0, 1]);
    expect(await run).toBe(2);
  } finally {
    setFrameWait(null);
  }
});

test("a frame that does not come holds a slice no longer than its cap", async () => {
  const frames = createFrameWaiter({ maxMs: 5 });
  await frames.wait();
  const started = performance.now();
  await frames.wait();
  expect(performance.now() - started).toBeLessThan(1000);
});
