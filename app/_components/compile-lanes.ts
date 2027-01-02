/**
 * How the post stack walks drawables through `compileAsync` (post-stack.ts
 * `compile`): side by side in a few lanes, each drawable once per material
 * across every walk that shares a record — a tile's own compile, then the
 * whole scene's at the boot, walk the same objects.
 *
 * Once means started, but a walk resolves only once every drawable in it
 * has been through its step: one another walk is compiling is not compiled
 * again, and not skipped either — the walk waits for that step at its end
 * (never inside a lane, so lanes do not stall on each other's). A compile
 * resolving means its drawables are uploaded (`compileAsync` uploads a
 * drawable's geometry once its node build is done), and the tile stream
 * drops the content's CPU copies on that word (tile-stream.ts
 * `dropContentCopies`): a buffer three meets for the first time after the
 * drop uploads empty, and its draw fails. A step that failed fails every
 * walk that waits for it — none of them uploaded that drawable.
 */
import { giveBack } from "@/lib/city/build-steps";

/** A compile waiting for its turn. */
interface Waiting {
  /** lets it go on */
  turn: () => void;
  /** how many may be in flight with it, itself among them */
  width: number;
}

/** One renderer's line of compiles. */
interface Line {
  /** the compiles whose `start` has run and that have not settled */
  inFlight: number;
  /** the least width of the compiles in flight: 1 lets none beside it */
  width: number;
  /** the next start is asked for, in a microtask or once the thread has
   *  been given back after the last one */
  asked: boolean;
  /** settles with the last compile started and all before it */
  settled: Promise<unknown>;
  /** the compiles waiting for their turn, oldest first */
  waiting: Waiting[];
  /** what waits for no compile to be in flight, ahead of the next */
  between: (() => void)[];
}

const lines = new WeakMap<object, Line>();

function lineOf(renderer: object): Line {
  let line = lines.get(renderer);
  if (!line) {
    line = {
      asked: false,
      between: [],
      inFlight: 0,
      settled: Promise.resolve(),
      waiting: [],
      width: 1,
    };
    lines.set(renderer, line);
  }
  return line;
}

/** The compiles queued or in flight on `renderer` (a debug read: on a
 *  slow GPU a tile shows after its compile wait while its compile still
 *  waits for its turn). */
export function compilesQueued(renderer: object): number {
  const line = lines.get(renderer);
  return line ? line.waiting.length + line.inFlight : 0;
}

/** Runs what waited for a moment without a compile. A change that throws
 *  stops neither the other changes nor the line: its error is thrown on
 *  its own, outside the compile it waited for. */
function runBetween(line: Line): void {
  for (const run of line.between.splice(0)) {
    try {
      run();
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }
}

/** Starts the next compile, if it may go now: beside those in flight only
 *  while each of them allows it and no change waits for them to end. */
function advance(line: Line): void {
  if (line.asked) {
    return;
  }
  if (line.inFlight === 0) {
    runBetween(line);
  }
  const [next] = line.waiting;
  if (!next) {
    return;
  }
  const width = line.inFlight === 0 ? next.width : line.width;
  const free = line.inFlight < Math.min(width, next.width);
  if (free && line.between.length === 0) {
    line.waiting.shift();
    line.width = Math.min(width, next.width);
    line.inFlight += 1;
    next.turn();
  }
}

/** Resolves to nothing: the line would else keep every compile's outcome. */
async function bothSettled(
  before: Promise<unknown>,
  compiling: Promise<unknown>
): Promise<void> {
  await Promise.allSettled([before, compiling]);
}

/** `advance`, once `ready` has settled. */
async function askAfter(line: Line, ready: Promise<void>): Promise<void> {
  if (line.asked) {
    return;
  }
  line.asked = true;
  await ready;
  line.asked = false;
  advance(line);
}

/** The compiles in flight on each renderer, by the names their callers gave. */
const inFlight = new WeakMap<object, string[]>();

/**
 * The compiles in flight on `renderer`, oldest first and joined by "+", or
 * null between turns: what the crash trail names beside an error of
 * three's own (create-app.ts), since a pipeline that fails to build says
 * its material, never which compile built it (Sentry CITY-WALK-13).
 */
export function compileInFlight(renderer: object): string | null {
  const named = inFlight.get(renderer);
  return named !== undefined && named.length > 0 ? named.join("+") : null;
}

/**
 * Runs `start` in its turn among the compiles of `renderer`, and resolves
 * as the compile it starts does. `start` makes the `compileAsync` call
 * itself, with whatever it sets up for the call's synchronous half (the
 * target, a swap, a clipping group) and puts back right after. `label`
 * names the turn while it runs (`compileInFlight`).
 *
 * Alone by default: once every compile queued before it has settled, and
 * with none started until it has. `width` lets up to that many be in
 * flight together. A drawable's compile is a node build on this thread,
 * then the GPU process's work on its pipeline: seconds each on a visitor's
 * first load, on threads of its own, so waiting for one before the next
 * begins only left them idle. The builds still come one by one, the
 * thread given back between them (`giveBack`).
 *
 * A compile also waits for those started before it: three hands a second
 * drawable the pipeline a first one is still compiling and says nothing of
 * the wait, so on its own word a tile showed before its pipelines were
 * there.
 */
export async function compileInTurn(
  renderer: object,
  start: () => Promise<void>,
  width = 1,
  label = "compile"
): Promise<void> {
  const line = lineOf(renderer);
  // its turn: `advance` counts it in and lets it go on
  await new Promise<void>((resolve) => {
    line.waiting.push({ turn: resolve, width });
    void askAfter(line, Promise.resolve());
  });
  const before = line.settled;
  const named = inFlight.get(renderer) ?? [];
  inFlight.set(renderer, named);
  named.push(label);
  try {
    const compiling = start();
    line.settled = bothSettled(before, compiling);
    if (width > 1) {
      void askAfter(line, giveBack());
    }
    await compiling;
  } finally {
    named.splice(named.indexOf(label), 1);
    line.inFlight -= 1;
    advance(line);
  }
  await before;
}

/**
 * Runs `change` once no compile is in flight on `renderer`: now if none
 * is, else as soon as those in flight settle, ahead of the compiles still
 * waiting for their turn (none starts meanwhile). For what a compile in flight reads after
 * its first yield: three's `compileAsync` (r187, r188) takes the target's
 * textures when it is called and makes each pipeline from their GPU
 * formats as it builds the item,
 * so a target resized meanwhile — its textures destroyed, made again only
 * by the next frame that draws into it — builds pipelines without a depth
 * format (an upstream workaround, docs/rendering.md, "Workarounds for
 * upstream bugs").
 */
export function betweenCompiles(renderer: object, change: () => void): void {
  const line = lineOf(renderer);
  if (line.inFlight > 0) {
    line.between.push(change);
  } else {
    change();
  }
}

/** What `compileInto` needs of the renderer. */
interface Targeted<Target> {
  /** whether the canvas has a depth buffer */
  depth: boolean;
  setRenderTarget: (target: Target | null) => void;
}

/**
 * Makes `into` the target (null: the canvas) and starts the compile
 * `call` makes, leaving `into` set: `compileAsync` builds for the target
 * current at the call. Up to three r187 the first item's node build went
 * on after the call had returned and read the target then, so a target
 * put back as the call returned was built for instead (the name plate's
 * shadow got the outline's two-channel output); r188 builds each item
 * inside its own state. Nothing has to put the target back: each frame
 * names the targets it draws into and ends on the canvas.
 *
 * For the call the renderer's own `depth` is the target's: a frame asks the
 * target whether it has a depth buffer, `compileAsync` (r188) the renderer,
 * so a pass without one got a pipeline no frame could use, and the first
 * that drew it made its own (docs/rendering.md, "Workarounds for upstream
 * bugs").
 */
export async function compileInto<Target extends { depthBuffer: boolean }, T>(
  renderer: Targeted<Target>,
  into: Target | null,
  call: () => Promise<T>
): Promise<T> {
  renderer.setRenderTarget(into);
  const { depth } = renderer;
  renderer.depth = into ? into.depthBuffer : depth;
  let compiling: Promise<T>;
  try {
    compiling = call();
  } finally {
    renderer.depth = depth;
  }
  return await compiling;
}

/** A drawable's step as the record holds it: the material it compiled
 *  for, and the step itself. */
export interface Compiling {
  material: unknown;
  settled: Promise<void>;
}

export interface LaneOptions<T> {
  lanes: number;
  /** a drawable to leave out (its tile left meanwhile) */
  skip?: (drawable: T) => boolean;
}

/**
 * Runs `step` over `list` in `opts.lanes` lanes, each drawable at most
 * once per material across every walk sharing `done`; resolves once each
 * has been through a step (this walk's or another's), rejects with the
 * first that failed.
 */
export async function compileInLanes<T extends { material?: unknown }>(
  list: readonly T[],
  step: (drawable: T) => Promise<void>,
  done: WeakMap<T, Compiling>,
  opts: LaneOptions<T>
): Promise<void> {
  let next = 0;
  /** other walks' steps over this walk's drawables */
  const others: Promise<void>[] = [];
  const lane = async () => {
    while (next < list.length) {
      const drawable = list[next];
      next += 1;
      const prior = done.get(drawable);
      if (prior && prior.material === drawable.material) {
        others.push(prior.settled);
        continue;
      }
      if (opts.skip?.(drawable)) {
        continue;
      }
      const settled = step(drawable);
      // recorded before the first await: no other lane runs in between
      done.set(drawable, { material: drawable.material, settled });
      await settled;
    }
  };
  await Promise.all(Array.from({ length: opts.lanes }, lane));
  await Promise.all(others);
}
