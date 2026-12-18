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

/** One renderer's line of compiles. */
interface Line {
  /** a compile's `start` has run and its compile has not settled */
  busy: boolean;
  /** the next start is asked for (in a microtask) */
  asked: boolean;
  /** the compiles waiting for their turn, oldest first: each the call
   *  that lets it go on */
  waiting: (() => void)[];
  /** what waits for the compile in flight to settle, ahead of the next */
  between: (() => void)[];
}

const lines = new WeakMap<object, Line>();

function lineOf(renderer: object): Line {
  let line = lines.get(renderer);
  if (!line) {
    line = { asked: false, between: [], busy: false, waiting: [] };
    lines.set(renderer, line);
  }
  return line;
}

/** The compiles queued or in flight on `renderer` (a debug read: on a
 *  slow GPU a tile shows after its compile wait while its compile still
 *  waits for its turn). */
export function compilesQueued(renderer: object): number {
  const line = lines.get(renderer);
  return line ? line.waiting.length + (line.busy ? 1 : 0) : 0;
}

/** Runs what waited between two compiles, then starts the next one. A
 *  change that throws stops neither the other changes nor the line: its
 *  error is thrown on its own, outside the compile it waited for. */
function advance(line: Line): void {
  line.asked = false;
  for (const run of line.between.splice(0)) {
    try {
      run();
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }
  const turn = line.waiting.shift();
  if (turn) {
    line.busy = true;
    turn();
  }
}

function ask(line: Line): void {
  if (line.busy || line.asked) {
    return;
  }
  line.asked = true;
  queueMicrotask(() => {
    if (!line.busy) {
      advance(line);
    }
  });
}

/** The compile in flight on each renderer, by the name its caller gave. */
const inFlight = new WeakMap<object, string>();

/**
 * The compile in flight on `renderer`, or null between turns: what the
 * crash trail names beside an error of three's own (create-app.ts), since
 * a pipeline that fails to build says its material, never which compile
 * built it (Sentry CITY-WALK-13).
 */
export function compileInFlight(renderer: object): string | null {
  return inFlight.get(renderer) ?? null;
}

/**
 * Runs `start` once every compile queued before it on `renderer` has
 * settled, and resolves as the compile it starts does. `label` names the
 * turn while it runs (`compileInFlight`). `start` makes the
 * `compileAsync` call itself, with whatever it sets up for the call's
 * synchronous half (the target, a swap, a clipping group) and puts back
 * right after.
 *
 * Two compiles must never be in flight at once — an upstream workaround
 * (docs/rendering.md, "Workarounds for upstream bugs"): three's
 * `compileAsync` (r187) holds the compile in progress as renderer state —
 * the target, the call depth, the render context — and takes it out and
 * puts it back around every await inside a build, so a second compile
 * resumes inside the first one's state, finishes it for it, and the first
 * then throws (`_finishPreCompile` of a null state) or builds against the
 * wrong context. Within one call three still compiles the GPU pipelines
 * side by side. Once three fixes it, `start` runs at once (and the post
 * stack's `releaseWhenSettled` waits for the anchors' own compiles
 * instead).
 */
export async function compileInTurn(
  renderer: object,
  start: () => Promise<void>,
  label = "compile"
): Promise<void> {
  const line = lineOf(renderer);
  // its turn: `advance` marks the line busy and lets this one go on
  await new Promise<void>((resolve) => {
    line.waiting.push(resolve);
    ask(line);
  });
  inFlight.set(renderer, label);
  try {
    await start();
  } finally {
    inFlight.delete(renderer);
    line.busy = false;
    advance(line);
  }
}

/**
 * Runs `change` once no compile is in flight on `renderer`: now if none
 * is, else as soon as the one in flight settles, ahead of the compiles
 * still waiting for their turn. For what a compile in flight reads after
 * its first await: three r187's `compileAsync` takes the target's textures
 * when it is called and makes each pipeline from their GPU formats later,
 * so a target resized meanwhile — its textures destroyed, made again only
 * by the next frame that draws into it — builds pipelines without a depth
 * format (an upstream workaround, docs/rendering.md, "Workarounds for
 * upstream bugs").
 */
export function betweenCompiles(renderer: object, change: () => void): void {
  const line = lineOf(renderer);
  if (line.busy) {
    line.between.push(change);
  } else {
    change();
  }
}

/** What `compileInto` needs of the renderer. */
interface Targeted<Target> {
  setRenderTarget: (target: Target | null) => void;
}

/**
 * Makes `into` the target (null: the canvas) and starts the compile
 * `call` makes, leaving `into` set: three r187's `compileAsync` sets each
 * work item's target as it begins it, but the first item's node build goes
 * on after the call has returned — after its vertex stage, in the same
 * task — and reads the target then for the fragment's output (its
 * components, the tone mapping): a target put back as the call returns
 * was built for instead. The name plate's shadow, compiled for the canvas
 * right after the selection outline's last compile had left its two-channel
 * blur target set, so got a two-component output its canvas pipeline
 * refused (an upstream workaround, docs/rendering.md, "Workarounds for
 * upstream bugs"). Nothing has to put the target back: each frame names
 * the targets it draws into and ends on the canvas.
 */
export async function compileInto<Target, T>(
  renderer: Targeted<Target>,
  into: Target | null,
  call: () => Promise<T>
): Promise<T> {
  renderer.setRenderTarget(into);
  return await call();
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
