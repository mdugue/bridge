/**
 * A build that gives the main thread back while it runs. A dressing's
 * builders (the trees, the rails and their ballast, the tram, the ask
 * sets) each ran as one task: on the phone profile (CPU ×4) up to 1.3 s in
 * which no frame was drawn — the stutter of every tile a flight reaches.
 * Their work is plain arithmetic over the tile's features and three
 * objects nothing draws yet, so it can stop anywhere: written as a
 * generator (`Steps`), a builder `yield`s where it may pause — between
 * features, cells, triangles — and its driver decides whether it does.
 *
 * `inSlices` runs one in slices of SLICE_MS, the main thread given back
 * between them (`scheduler.yield`: the browser's, or main-yield.ts's on
 * WebKit — input and frames run in between); `finished` runs the rest at
 * once (a test, a question that needs the ask sets now). A builder reads
 * the ground through the scene's `heightAt` as before; a level that lands
 * between two slices is read by the later ones, as it was by the later
 * builders before.
 */
export type Steps<T> = Generator<void, T, void>;

/** How long a slice runs before it gives the thread back (ms): half a
 *  60 Hz frame — the frame's own work on a phone is the other half and
 *  more. */
export const SLICE_MS = 8;
/** The slice while the camera rests (ms): the picture holds still, so a
 *  frame that comes a slice later shows nothing missing, and the tile
 *  under way is dressed in less than half the time — on a phone a frame's own
 *  work is 30 ms and more, and each pause costs one. */
export const REST_SLICE_MS = 30;

let budget = SLICE_MS;
let budgetUntil = Number.POSITIVE_INFINITY;

/** The slice `inSlices` runs from its next one on (ms), for `holdsMs`
 *  (back to SLICE_MS after it): the scene sets SLICE_MS while anything on
 *  screen moves, REST_SLICE_MS while nothing does — renewed with every
 *  frame it draws, so a loop that stops drawing (a hidden page, a sheet
 *  that scrolls over it) leaves the short slices behind. */
export function setSliceBudget(
  ms: number,
  holdsMs = Number.POSITIVE_INFINITY
): void {
  budget = ms;
  budgetUntil = performance.now() + holdsMs;
}

const sliceBudget = (): number =>
  performance.now() < budgetUntil ? budget : SLICE_MS;

/** Runs `steps` to its end, here and now. */
export function finished<T>(steps: Steps<T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) {
      return r.value;
    }
  }
}

/** What `giveBack` waits for where the scene draws (`setFrameWait`). */
let frameWait: (() => Promise<void>) | null = null;

/**
 * Where the thread draws the scene, `giveBack` keeps the builds to their
 * share of each frame and then waits for the next one (`createFrameWaiter`)
 * instead of giving back a task: `scheduler.yield` resumes ahead of every
 * other task, and in the scene's worker (ADR 0061) its continuations kept
 * the animation frame and the page's input messages waiting — the city
 * stood for up to 2 s while a tile was dressed in 8 ms slices (measured on
 * an M1 Max, 2026-12-17: the longest gap 2.0 s → under 0.1 s, input to the
 * next picture p90 1.4 s → 28 ms, with a frame between every two slices).
 * Null: back to the next task.
 */
export function setFrameWait(wait: (() => Promise<void>) | null): void {
  frameWait = wait;
}

/** How long a slice waits for a frame at most (ms): a loop that holds
 *  its frames (a hidden page) does not hold the builds. */
export const FRAME_WAIT_MAX_MS = 50;
/** The share of a frame's free time the builds may take after it: the
 *  rest is slack, so the next frame is not late for them. */
export const FRAME_SHARE = 0.75;

/** The next task: `scheduler.yield` where there is one, else a timer. */
async function nextTask(): Promise<void> {
  const host = globalThis as {
    scheduler?: { yield?: () => Promise<void> };
  };
  if (typeof host.scheduler?.yield === "function") {
    await host.scheduler.yield();
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

export interface FrameWaiter {
  /** for `setFrameWait`: the next task while the builds are within their
   *  share of the frame since the last tick, else the next tick */
  wait: () => Promise<void>;
  /** the loop's tick, after its frame: what that frame's work took (ms) */
  tick: (costMs?: number) => void;
}

/**
 * The scene's frames as the builds see them: after each tick the builds
 * run for FRAME_SHARE of what the frame leaves free (the interval between
 * ticks less the frame's own work, smoothed; at least one slice), then
 * wait for the next tick — or `maxMs`, which counts as one. A GPU at
 * 60 Hz leaves them about a slice a frame; a slow software renderer,
 * whose frames come a second apart with the thread idle between, most of
 * that second.
 */
export function createFrameWaiter(
  opts: { maxMs?: number; now?: () => number } = {}
): FrameWaiter {
  const { maxMs = FRAME_WAIT_MAX_MS, now = () => performance.now() } = opts;
  let waiting: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastTick = Number.NEGATIVE_INFINITY;
  // (a 60 Hz frame and no work until measured)
  let interval = 1000 / 60;
  let cost = 0;
  const release = () => {
    clearTimeout(timer);
    timer = undefined;
    const ready = waiting;
    waiting = [];
    for (const resolve of ready) {
      resolve();
    }
  };
  let ticks = 0;
  const tick = (costMs = 0) => {
    const at = now();
    // smoothed from the first measure on (not from the guess)
    const keep = ticks > 1 ? 0.8 : 0;
    if (ticks > 0) {
      interval = interval * keep + Math.min(at - lastTick, 1000) * (1 - keep);
    }
    cost = ticks > 0 ? cost * 0.8 + costMs * 0.2 : costMs;
    ticks += 1;
    lastTick = at;
    release();
  };
  const room = () => Math.max(SLICE_MS, (interval - cost) * FRAME_SHARE);
  const wait = async () => {
    if (now() - lastTick < room()) {
      await nextTask();
      return;
    }
    await new Promise<void>((resolve) => {
      waiting.push(resolve);
      timer ??= setTimeout(() => {
        // no frame came: the builds take one frame's room again
        lastTick = now();
        release();
      }, maxMs);
    });
  };
  return { wait, tick };
}

/** The thread given back: within the scene's frame where it draws one
 *  (`setFrameWait`), else in a later task. */
export async function giveBack(): Promise<void> {
  await (frameWait ?? nextTask)();
}

/**
 * Runs `steps` in slices of about `sliceMs` (the budget the scene set,
 * `setSliceBudget`, where not given), the thread given back between them. A step longer than a slice runs whole (the builders keep theirs
 * short). Rejects with `signal`'s reason before the first slice and at
 * every pause after it fires: the build of a tile that left stops there
 * (its caller frees what was built).
 */
export async function inSlices<T>(
  steps: Steps<T>,
  opts: { now?: () => number; signal?: AbortSignal; sliceMs?: number } = {}
): Promise<T> {
  const { now = () => performance.now(), signal, sliceMs } = opts;
  signal?.throwIfAborted();
  let start = now();
  for (;;) {
    const r = steps.next();
    if (r.done) {
      return r.value;
    }
    if (now() - start >= (sliceMs ?? sliceBudget())) {
      await giveBack();
      signal?.throwIfAborted();
      start = now();
    }
  }
}

/** `fn` over `items` in runs of `size`, a step after each run: for a loop
 *  whose items are each cheap (a tree's placement, a triangle). */
export function* inRuns<I, T>(
  items: readonly I[],
  size: number,
  fn: (run: I[]) => T[]
): Steps<T[]> {
  const out: T[] = [];
  for (let i = 0; i < items.length; i += size) {
    for (const v of fn(items.slice(i, i + size))) {
      out.push(v);
    }
    yield;
  }
  return out;
}

/** `steps` while `go` says so: stops (undefined) at the first step it
 *  says no before — another driver may finish them (`finished`). */
export function* onlyWhile<T>(
  steps: Steps<T>,
  go: () => boolean
): Steps<T | undefined> {
  for (;;) {
    if (!go()) {
      return undefined;
    }
    const r = steps.next();
    if (r.done) {
      return r.value;
    }
    yield;
  }
}
