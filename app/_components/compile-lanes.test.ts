import { expect, test } from "bun:test";
import {
  betweenCompiles,
  compileInFlight,
  compileInLanes,
  compileInto,
  compileInTurn,
  compilesQueued,
} from "./compile-lanes";
import type { Compiling } from "./compile-lanes";

interface Item {
  id: string;
  material: string;
}

/** Steps that run until the test ends them, noting each start. */
function heldSteps() {
  const started: string[] = [];
  const ends = new Map<
    string,
    { finish: () => void; fail: (e: Error) => void }
  >();
  const step = async (item: Item) =>
    await new Promise<void>((resolve, reject) => {
      started.push(item.id);
      ends.set(item.id, { finish: resolve, fail: reject });
    });
  const end = (id: string) => ends.get(id)?.finish();
  const fail = (id: string, error: Error) => ends.get(id)?.fail(error);
  return { started, step, end, fail };
}

const settle = async () =>
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** Whether `promise` has settled by now, and how. */
function watch(promise: Promise<unknown>) {
  const state = { settled: false, error: undefined as unknown };
  const record = async () => {
    try {
      await promise;
      state.settled = true;
    } catch (error) {
      state.settled = true;
      state.error = error;
    }
  };
  record().catch(() => {
    // `record` handles the rejection itself
  });
  return state;
}

test("a walk over drawables another walk is compiling resolves only once their steps have, its own lanes going on meanwhile", async () => {
  const done = new WeakMap<Item, Compiling>();
  const { started, step, end } = heldSteps();
  const a = { id: "a", material: "m" };
  const b = { id: "b", material: "m" };
  const c = { id: "c", material: "m" };
  // a tile's own compile, in one lane
  const tile = watch(compileInLanes([a, b], step, done, { lanes: 1 }));
  await settle();
  // the boot's compile of the whole scene: a is the tile's, so it takes b
  // and c
  const boot = watch(compileInLanes([a, b, c], step, done, { lanes: 2 }));
  await settle();
  expect(started).toEqual(["a", "b", "c"]);
  end("a");
  await settle();
  // the tile's lane met b, which the boot is compiling: not uploaded yet
  expect(tile.settled).toBe(false);
  end("c");
  await settle();
  expect(boot.settled).toBe(false);
  end("b");
  await settle();
  expect(tile).toEqual({ settled: true, error: undefined });
  expect(boot).toEqual({ settled: true, error: undefined });
  // each compiled once; a walk over them now resolves without a step
  await compileInLanes([a, b, c], step, done, { lanes: 4 });
  expect(started).toEqual(["a", "b", "c"]);
  // ...until a drawable wears another material
  b.material = "n";
  const again = watch(compileInLanes([a, b], step, done, { lanes: 4 }));
  await settle();
  expect(started).toEqual(["a", "b", "c", "b"]);
  end("b");
  await settle();
  expect(again.settled).toBe(true);
});

test("a step that failed fails every walk that waits for it: none of them uploaded that drawable", async () => {
  const done = new WeakMap<Item, Compiling>();
  const { step, fail } = heldSteps();
  const a = { id: "a", material: "m" };
  const first = watch(compileInLanes([a], step, done, { lanes: 4 }));
  await settle();
  const second = watch(compileInLanes([a], step, done, { lanes: 4 }));
  const lost = new RangeError("Allocation failure.");
  fail("a", lost);
  await settle();
  expect(first).toEqual({ settled: true, error: lost });
  expect(second).toEqual({ settled: true, error: lost });
});

test("a drawable left out (its tile left) gets no step", async () => {
  const done = new WeakMap<Item, Compiling>();
  const ran: string[] = [];
  await compileInLanes(
    [
      { id: "kept", material: "m" },
      { id: "gone", material: "m" },
    ],
    async (item) => {
      ran.push(item.id);
    },
    done,
    { lanes: 4, skip: (item) => item.id === "gone" }
  );
  expect(ran).toEqual(["kept"]);
});

const item = (id: string): Item => ({ id, material: "m" });

test("the compiles on one renderer run in turn, each once the one before has settled, failed or not", async () => {
  const renderer = {};
  const { started, step, end, fail } = heldSteps();
  const first = watch(
    compileInTurn(renderer, async () => await step(item("a")))
  );
  const second = watch(
    compileInTurn(renderer, async () => await step(item("b")))
  );
  const third = watch(
    compileInTurn(renderer, async () => await step(item("c")))
  );
  // another renderer's (a second app's) compile does not wait for these
  const other = watch(compileInTurn({}, async () => await step(item("other"))));
  await settle();
  expect(started).toEqual(["a", "other"]);
  const lost = new RangeError("Allocation failure.");
  fail("a", lost);
  await settle();
  expect(first).toEqual({ settled: true, error: lost });
  expect(started).toEqual(["a", "other", "b"]);
  end("b");
  await settle();
  expect(second.settled).toBe(true);
  expect(started).toEqual(["a", "other", "b", "c"]);
  end("c");
  end("other");
  await settle();
  expect(third).toEqual({ settled: true, error: undefined });
  expect(other.settled).toBe(true);
});

test("a change between compiles waits for the one in flight, and goes ahead of those still waiting", async () => {
  const renderer = {};
  const { started, step, end } = heldSteps();
  const changes: string[] = [];
  // none in flight: at once
  betweenCompiles(renderer, () => {
    changes.push("idle");
  });
  expect(changes).toEqual(["idle"]);
  const first = watch(
    compileInTurn(renderer, async () => await step(item("a")))
  );
  const second = watch(
    compileInTurn(renderer, async () => await step(item("b")))
  );
  await settle();
  expect(started).toEqual(["a"]);
  betweenCompiles(renderer, () => {
    changes.push(`resize ${started.join("")}`);
  });
  expect(changes).toEqual(["idle"]);
  end("a");
  await settle();
  // after a, before b starts
  expect(first.settled).toBe(true);
  expect(changes).toEqual(["idle", "resize a"]);
  expect(started).toEqual(["a", "b"]);
  expect(compilesQueued(renderer)).toBe(1);
  end("b");
  await settle();
  expect(second.settled).toBe(true);
  expect(compilesQueued(renderer)).toBe(0);
});

test("compiles that allow it run side by side, resolve in order, and stay clear of one that runs alone", async () => {
  const renderer = {};
  const { started, step, end, fail } = heldSteps();
  const wide = (id: string) =>
    watch(compileInTurn(renderer, async () => await step(item(id)), 2));
  const a = wide("a");
  const b = wide("b");
  const c = wide("c");
  const alone = watch(
    compileInTurn(renderer, async () => await step(item("alone")))
  );
  const d = wide("d");
  await settle();
  await settle();
  // two at a time; the third waits for a place
  expect(started).toEqual(["a", "b"]);
  // b may draw with a pipeline a is still compiling
  end("b");
  await settle();
  await settle();
  expect(b.settled).toBe(false);
  expect(started).toEqual(["a", "b", "c"]);
  // a's failure is a's alone
  const lost = new RangeError("Allocation failure.");
  fail("a", lost);
  await settle();
  expect(a).toEqual({ settled: true, error: lost });
  expect(b).toEqual({ settled: true, error: undefined });
  expect(started).toEqual(["a", "b", "c"]);
  // a change waits for all in flight, and lets none start before it
  let changed = "";
  betweenCompiles(renderer, () => {
    changed = started.join("");
  });
  end("c");
  await settle();
  expect(c.settled).toBe(true);
  expect(changed).toBe("abc");
  expect(started).toEqual(["a", "b", "c", "alone"]);
  await settle();
  expect(started).toEqual(["a", "b", "c", "alone"]);
  end("alone");
  await settle();
  expect(alone.settled).toBe(true);
  expect(started).toEqual(["a", "b", "c", "alone", "d"]);
  end("d");
  await settle();
  expect(d.settled).toBe(true);
});

test("a compile is started into its target and leaves it set", async () => {
  const mask = { depthBuffer: false };
  const set: (typeof mask | null)[] = [];
  const renderer = {
    depth: true,
    setRenderTarget: (t: typeof mask | null) => {
      set.push(t);
    },
  };
  let calledWith: unknown;
  const call = async () => {
    calledWith = [set.at(-1), renderer.depth];
    await settle();
    return 7;
  };
  const compiling = compileInto(renderer, mask, call);
  // the target's depth for the call alone: frames draw meanwhile
  expect(calledWith).toEqual([mask, false]);
  expect(renderer.depth).toBe(true);
  expect(await compiling).toBe(7);
  // no target put back after the call
  expect(set).toEqual([mask]);
  // the canvas has the renderer's own
  await compileInto(renderer, null, call);
  expect(calledWith).toEqual([null, true]);
});

test("a renderer's compile in flight is named while its turn runs, a failed one too", async () => {
  const renderer = {};
  const { step, end, fail } = heldSteps();
  expect(compileInFlight(renderer)).toBeNull();
  const first = watch(
    compileInTurn(renderer, async () => await step(item("a")), 1, "outline")
  );
  const second = watch(
    compileInTurn(renderer, async () => await step(item("b")), 1, "nameplate")
  );
  await settle();
  expect(compileInFlight(renderer)).toBe("outline");
  fail("a", new Error("lost"));
  await settle();
  expect(first.settled).toBe(true);
  expect(compileInFlight(renderer)).toBe("nameplate");
  end("b");
  await settle();
  expect(second.settled).toBe(true);
  expect(compileInFlight(renderer)).toBeNull();
  // side by side, each is named
  for (const id of ["c", "d"]) {
    watch(compileInTurn(renderer, async () => await step(item(id)), 2, id));
  }
  await settle();
  await settle();
  expect(compileInFlight(renderer)).toBe("c+d");
  end("c");
  await settle();
  await settle();
  expect(compileInFlight(renderer)).toBe("d");
  end("d");
});
