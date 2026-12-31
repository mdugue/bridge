import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { dropKeys, holdKey } from "./lasso-press";
import { attachTouchControls, LONG_PRESS_MS } from "./touch-controls";
import type {
  DragStep,
  PairStep,
  TouchControlsCallbacks,
} from "./touch-controls";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

interface FiredPointer {
  button?: number;
  clientX: number;
  clientY: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  pointerId: number;
  pointerType?: string;
  timeStamp?: number;
}

// The long press waits on the page's clock, Bun's fake one here:
// `elapse(ms)` moves it on (by default by a whole long press).
const elapse = (ms = LONG_PRESS_MS) => jest.advanceTimersByTime(ms);

/**
 * DOM-free harness: a fake element that records the listeners
 * attachTouchControls registers, so a test can replay pointer events against
 * them. Touch pointers never consult `document`, so no browser is needed.
 */
function harness() {
  const handlers = new Map<string, (e: PointerEvent) => void>();
  const ownerDocument = {
    pointerLockElement: null as unknown,
    exitPointerLock: () => {
      ownerDocument.pointerLockElement = null;
    },
  };
  const element = {
    ownerDocument,
    addEventListener: (type: string, fn: (e: PointerEvent) => void) =>
      handlers.set(type, fn),
    removeEventListener: (type: string) => handlers.delete(type),
    setPointerCapture: () => {},
    style: { cursor: "" },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }),
  } as unknown as HTMLElement;

  const calls = {
    press: 0,
    grab: [] as { x: number; y: number; hand: string }[],
    drag: [] as DragStep[],
    release: [] as number[],
    mouseLook: [] as [number, number][],
    pairStart: 0,
    pair: [] as PairStep[],
    pairEnd: 0,
    doubleTap: [] as [number, number][],
    tap: [] as [number, number][],
    longPress: [] as [number, number][],
    wheel: [] as number[],
    wheelAt: [] as [number, number][],
    zoom: [] as number[],
  };
  const callbacks: TouchControlsCallbacks = {
    onPress: () => {
      calls.press += 1;
    },
    onGrab: ({ x, y }, hand) => {
      calls.grab.push({ x, y, hand });
    },
    onDrag: (step) => {
      calls.drag.push(step);
    },
    onRelease: (stillMs) => {
      calls.release.push(stillMs);
    },
    onMouseLook: (dx, dy) => {
      calls.mouseLook.push([dx, dy]);
    },
    onPairStart: () => {
      calls.pairStart += 1;
    },
    onPair: (step) => {
      calls.pair.push(step);
    },
    onPairEnd: () => {
      calls.pairEnd += 1;
    },
    onDoubleTap: ({ x, y }) => {
      calls.doubleTap.push([x, y]);
    },
    onWheelDolly: (amount, { x, y }) => {
      calls.wheel.push(amount);
      calls.wheelAt.push([x, y]);
    },
    onWheelZoom: (ratio) => {
      calls.zoom.push(ratio);
    },
    onTap: ({ x, y }) => {
      calls.tap.push([x, y]);
    },
    onLongPress: ({ x, y }) => {
      calls.longPress.push([x, y]);
    },
  };
  const { detach } = attachTouchControls(element, callbacks);
  const fire = (type: string, e: FiredPointer) =>
    handlers.get(type)?.({
      type,
      pointerType: "touch",
      button: 0,
      timeStamp: 0,
      ...e,
    } as unknown as PointerEvent);
  const lock = (on: boolean) => {
    ownerDocument.pointerLockElement = on ? element : null;
  };
  const mouseMove = (movementX: number, movementY: number) =>
    handlers.get("mousemove")?.({
      movementX,
      movementY,
    } as unknown as PointerEvent);
  const wheel = (
    deltaY: number,
    mods: {
      altKey?: boolean;
      clientX?: number;
      clientY?: number;
      ctrlKey?: boolean;
      deltaMode?: number;
    } = {}
  ) => {
    let prevented = false;
    handlers.get("wheel")?.({
      deltaY,
      deltaMode: 0,
      clientX: 200,
      clientY: 400,
      ...mods,
      preventDefault: () => {
        prevented = true;
      },
    } as unknown as PointerEvent);
    return prevented;
  };
  const contextMenu = () => {
    let prevented = false;
    handlers.get("contextmenu")?.({
      preventDefault: () => {
        prevented = true;
      },
    } as unknown as PointerEvent);
    return prevented;
  };
  /** Safari's trackpad pinch: its gesture events, at a client point */
  const gesture = (type: string, scale: number, clientX = 200, clientY = 400) =>
    handlers.get(type)?.({
      clientX,
      clientY,
      scale,
      preventDefault: () => {},
    } as unknown as PointerEvent);
  return {
    calls,
    contextMenu,
    detach,
    element,
    gesture,
    fire,
    lock,
    mouseMove,
    ownerDocument,
    wheel,
  };
}

/** How far two fingers have spread (ratio) by the pair steps so far. */
const spreadOf = (steps: PairStep[]) =>
  Math.exp(steps.reduce((sum, p) => sum + p.zoom, 0));

test("a drag takes hold where it came down, moves by the events' steps and lets go", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 200, clientY: 400 });
  expect(calls.press).toBe(1);
  // a finger rolls: within the slop it may still become a tap
  fire("pointermove", {
    pointerId: 1,
    clientX: 206,
    clientY: 400,
    timeStamp: 16,
  });
  expect(calls.grab).toEqual([]);
  fire("pointermove", {
    pointerId: 1,
    clientX: 220,
    clientY: 400,
    timeStamp: 32,
  });
  fire("pointermove", {
    pointerId: 1,
    clientX: 225,
    clientY: 397,
    timeStamp: 48,
  });
  // held at the press's own point: nothing is lost to the slop
  expect(calls.grab).toHaveLength(1);
  expect(calls.grab[0].hand).toBe("first");
  expect(calls.grab[0].x).toBeCloseTo(0, 10);
  expect(calls.drag.map((d) => [d.dx, d.dy])).toEqual([
    [20, 0],
    [5, -3],
  ]);
  expect(calls.drag[1].ms).toBe(16);
  expect(calls.drag[1].x).toBeCloseTo(0.125, 10);
  fire("pointerup", {
    pointerId: 1,
    clientX: 225,
    clientY: 397,
    timeStamp: 60,
  });
  expect(calls.release).toEqual([12]);
  expect(calls.tap).toEqual([]);
});

test("the right button and a Ctrl drag are the second hand; a mouse is steadier than a finger", () => {
  for (const by of [{ button: 2 }, { ctrlKey: true }, { metaKey: true }]) {
    const { fire, calls } = harness();
    const mouse = { pointerId: 1, pointerType: "mouse", ...by };
    fire("pointerdown", { ...mouse, clientX: 200, clientY: 400 });
    fire("pointermove", { ...mouse, clientX: 206, clientY: 400 });
    expect(calls.grab.map((g) => g.hand)).toEqual(["second"]);
    fire("pointerup", { ...mouse, clientX: 206, clientY: 400 });
    expect(calls.release).toHaveLength(1);
    // nor is a right click a question
    fire("pointerdown", { ...mouse, clientX: 200, clientY: 400 });
    fire("pointerup", { ...mouse, clientX: 200, clientY: 400 });
    expect(calls.tap).toEqual([]);
  }
});

test("a Shift drag with the mouse draws the lasso: it holds nothing; its click still asks", () => {
  const { fire, calls } = harness();
  const mouse = { pointerType: "mouse", shiftKey: true };
  fire("pointerdown", { ...mouse, pointerId: 1, clientX: 0, clientY: 0 });
  fire("pointermove", { ...mouse, pointerId: 1, clientX: 40, clientY: 30 });
  fire("pointerup", { ...mouse, pointerId: 1, clientX: 40, clientY: 30 });
  expect(calls.grab).toEqual([]);
  fire("pointerdown", {
    ...mouse,
    pointerId: 2,
    clientX: 100,
    clientY: 100,
    timeStamp: 1000,
  });
  fire("pointerup", {
    ...mouse,
    pointerId: 2,
    clientX: 100,
    clientY: 100,
    timeStamp: 1050,
  });
  expect(calls.tap).toHaveLength(1);
});

test("Shift with a walk key held is the sprint: the drag still steers", () => {
  const { fire, calls } = harness();
  holdKey("KeyW", true);
  const mouse = { pointerType: "mouse", shiftKey: true };
  fire("pointerdown", { ...mouse, pointerId: 1, clientX: 0, clientY: 0 });
  fire("pointermove", { ...mouse, pointerId: 1, clientX: 40, clientY: 30 });
  dropKeys();
  expect(calls.drag.length).toBeGreaterThan(0);
});

test("a press whose capture the lasso took ends there: the next click asks", () => {
  const { fire, calls } = harness();
  const mouse = { pointerType: "mouse", shiftKey: true };
  fire("pointerdown", { ...mouse, pointerId: 1, clientX: 0, clientY: 0 });
  fire("pointermove", { ...mouse, pointerId: 1, clientX: 40, clientY: 30 });
  fire("lostpointercapture", {
    ...mouse,
    pointerId: 1,
    clientX: 40,
    clientY: 30,
  });
  expect(calls.tap).toEqual([]);
  const click = { pointerType: "mouse", pointerId: 2, clientX: 9, clientY: 9 };
  fire("pointerdown", { ...click, timeStamp: 1000 });
  fire("pointermove", { ...click, clientX: 10, timeStamp: 1010 });
  fire("pointerup", { ...click, clientX: 10, timeStamp: 1050 });
  expect(calls.tap).toHaveLength(1);
});

test("two fingers report how they spread, turn and move, and what they mean", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 0, clientY: 0 });
  fire("pointerdown", { pointerId: 2, clientX: 100, clientY: 0 });
  expect(calls.pairStart).toBe(1);
  fire("pointermove", { pointerId: 2, clientX: 200, clientY: 0 });
  expect(spreadOf(calls.pair)).toBeCloseTo(2, 5);
  expect(calls.pair[0].dx).toBe(50);
  expect(calls.pair[0].intent).toBe("zoom");
  // a quarter turn clockwise on the screen (y down)
  fire("pointermove", { pointerId: 2, clientX: 0, clientY: 200 });
  expect(calls.pair[1].twist).toBeCloseTo(-Math.PI / 2, 5);
  // a zoom stays one, whatever the fingers do next
  expect(calls.pair[1].intent).toBe("zoom");

  const up = harness();
  up.fire("pointerdown", { pointerId: 1, clientX: 0, clientY: 300 });
  up.fire("pointerdown", { pointerId: 2, clientX: 100, clientY: 300 });
  for (const y of [294, 288, 282, 276]) {
    up.fire("pointermove", { pointerId: 1, clientX: 0, clientY: y });
    up.fire("pointermove", { pointerId: 2, clientX: 100, clientY: y });
  }
  expect(up.calls.pair[0].intent).toBeNull();
  expect(up.calls.pair.at(-1)?.intent).toBe("tilt");
});

test("lifting one of three fingers re-anchors the pinch on the surviving pair", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 0, clientY: 0 });
  fire("pointerdown", { pointerId: 2, clientX: 100, clientY: 0 });
  fire("pointerdown", { pointerId: 3, clientX: 0, clientY: 300 });
  expect(calls.pairStart).toBe(1);

  fire("pointerup", { pointerId: 2, clientX: 100, clientY: 0 });
  expect(calls.pairStart).toBe(2);

  // The baseline is now the 1-3 distance (300), not the stale 1-2 one (100):
  // a 30 px spread is a 1.1x zoom, not 3.3x.
  fire("pointermove", { pointerId: 3, clientX: 0, clientY: 330 });
  expect(spreadOf(calls.pair)).toBeCloseTo(1.1, 5);
});

test("a second finger ends the drag without a swing; the one left over drags on from where it is", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
  fire("pointermove", { pointerId: 1, clientX: 140, clientY: 100 });
  fire("pointerdown", { pointerId: 2, clientX: 300, clientY: 100 });
  expect(calls.release).toEqual([Number.POSITIVE_INFINITY]);
  fire("pointerup", { pointerId: 1, clientX: 140, clientY: 100 });
  expect(calls.pairEnd).toBe(1);
  fire("pointermove", { pointerId: 2, clientX: 303, clientY: 100 });
  expect(calls.grab).toHaveLength(2);
  expect(calls.grab[1]).toEqual({ x: 0.5, y: 0.75, hand: "first" });
  expect(calls.drag.at(-1)?.dx).toBe(3);
});

test("two quick taps at the same spot are one double tap in NDC, and no question", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 200, clientY: 400 });
  fire("pointerup", {
    pointerId: 1,
    clientX: 200,
    clientY: 400,
    timeStamp: 10,
  });
  elapse(150);
  fire("pointerdown", { pointerId: 2, clientX: 200, clientY: 400 });
  elapse(200);
  fire("pointerup", {
    pointerId: 2,
    clientX: 200,
    clientY: 400,
    timeStamp: 210,
  });
  elapse();
  expect(calls.doubleTap).toHaveLength(1);
  const [ndcX, ndcY] = calls.doubleTap[0];
  expect(ndcX).toBeCloseTo(0, 10);
  expect(ndcY).toBeCloseTo(0, 10);
  expect(calls.tap).toEqual([]);
});

test("a single tap asks once no second one came, in NDC, y up", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 300, clientY: 200 });
  fire("pointerup", {
    pointerId: 1,
    clientX: 300,
    clientY: 200,
    timeStamp: 10,
  });
  expect(calls.tap).toEqual([]);
  elapse(300);
  expect(calls.tap).toEqual([[0.5, 0.5]]);
  expect(calls.doubleTap).toEqual([]);
});

test("two taps apart ask twice; a drag right after a tap drops it", () => {
  const { fire, calls } = harness();
  const tap = (id: number, x: number, timeStamp: number) => {
    fire("pointerdown", { pointerId: id, clientX: x, clientY: 400, timeStamp });
    fire("pointerup", {
      pointerId: id,
      clientX: x,
      clientY: 400,
      timeStamp: timeStamp + 10,
    });
  };
  tap(1, 100, 0);
  tap(2, 300, 100);
  elapse(300);
  expect(calls.tap).toHaveLength(2);
  tap(3, 100, 2000);
  fire("pointerdown", { pointerId: 4, clientX: 100, clientY: 400 });
  fire("pointermove", { pointerId: 4, clientX: 160, clientY: 400 });
  elapse(300);
  expect(calls.tap).toHaveLength(2);
});

test("a click asks at once", () => {
  const { fire, calls } = harness();
  const mouse = {
    pointerId: 1,
    clientX: 300,
    clientY: 200,
    pointerType: "mouse",
  };
  fire("pointerdown", mouse);
  fire("pointerup", { ...mouse, timeStamp: 10 });
  expect(calls.tap).toEqual([[0.5, 0.5]]);
});

test("a drag is never a tap, so it cannot start a double tap", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 200, clientY: 400 });
  fire("pointermove", { pointerId: 1, clientX: 230, clientY: 400 });
  fire("pointerup", {
    pointerId: 1,
    clientX: 230,
    clientY: 400,
    timeStamp: 10,
  });
  fire("pointerdown", { pointerId: 2, clientX: 230, clientY: 400 });
  fire("pointerup", {
    pointerId: 2,
    clientX: 230,
    clientY: 400,
    timeStamp: 210,
  });
  elapse(300);
  expect(calls.doubleTap).toEqual([]);
  expect(calls.tap).toHaveLength(1);
});

test("the wheel moves like a pinch: up = forward, proportional, capped, and the page never scrolls", () => {
  const { wheel, calls } = harness();
  expect(wheel(-100)).toBe(true);
  expect(wheel(100)).toBe(true);
  expect(calls.wheel).toHaveLength(2);
  expect(calls.wheel[0]).toBeGreaterThan(0);
  expect(calls.wheel[1]).toBeCloseTo(-calls.wheel[0], 10);
  // Three lines are 48 px: about half a 100 px notch.
  wheel(-3, { deltaMode: 1 });
  expect(calls.wheel[2]).toBeCloseTo(calls.wheel[0] * 0.48, 10);
  // A trackpad pinch (ctrlKey) reacts to its small deltas; a fling is capped.
  wheel(-10, { ctrlKey: true });
  expect(calls.wheel[3]).toBeGreaterThan(calls.wheel[0] / 2);
  wheel(-100_000);
  expect(calls.wheel[4]).toBe(0.5);
  expect(calls.zoom).toEqual([]);
});

test("the wheel heads for the pointer: its spot comes along in NDC", () => {
  const { wheel, calls } = harness();
  // the element is 400 × 800 at the origin
  wheel(-100, { clientX: 300, clientY: 200 });
  expect(calls.wheelAt).toEqual([[0.5, 0.5]]);
});

test("in pointer lock the wheel heads for the crosshair, not where the lock began", () => {
  const { wheel, lock, gesture, calls } = harness();
  lock(true);
  wheel(-100, { clientX: 300, clientY: 200 });
  gesture("gesturestart", 1);
  gesture("gesturechange", 1.2, 300, 200);
  expect(calls.wheelAt).toEqual([
    [0, 0],
    [0, 0],
  ]);
});

test("Safari's gesture events leave a pinch to the touch pointers down", () => {
  const { fire, gesture, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
  gesture("gesturestart", 1);
  gesture("gesturechange", 1.5);
  expect(calls.wheel).toEqual([]);
});

test("Safari's trackpad pinch dollies like a pinch, about the pointer", () => {
  const { gesture, calls } = harness();
  gesture("gesturestart", 1);
  gesture("gesturechange", 2, 100, 600);
  gesture("gesturechange", 2);
  gesture("gesturechange", 1);
  expect(calls.wheel).toHaveLength(3);
  // twice the spread is ln 2 forward, capped like a flung wheel
  expect(calls.wheel[0]).toBe(0.5);
  expect(calls.wheel[1]).toBe(0);
  expect(calls.wheel[2]).toBe(-0.5);
  expect(calls.wheelAt[0]).toEqual([-0.5, -0.5]);
});

test("the mouse cursor is an open hand, closed while it drags", () => {
  const { element, fire } = harness();
  expect(element.style.cursor).toBe("grab");
  fire("pointerdown", {
    pointerId: 1,
    clientX: 0,
    clientY: 0,
    pointerType: "mouse",
  });
  expect(element.style.cursor).toBe("grabbing");
  fire("pointerup", {
    pointerId: 1,
    clientX: 30,
    clientY: 0,
    pointerType: "mouse",
  });
  expect(element.style.cursor).toBe("grab");
});

test("Alt + wheel is one zoom step, up = in", () => {
  const { wheel, calls } = harness();
  wheel(-100, { altKey: true });
  wheel(100, { altKey: true });
  expect(calls.wheel).toEqual([]);
  expect(calls.zoom[0]).toBeGreaterThan(1);
  expect(calls.zoom[1]).toBeCloseTo(1 / calls.zoom[0], 10);
});

test("pointer lock turns mouse motion into mouse-look and silences the hand", () => {
  const { fire, lock, mouseMove, calls } = harness();
  mouseMove(5, 0);
  expect(calls.mouseLook).toEqual([]);
  lock(true);
  mouseMove(5, -2);
  fire("pointerdown", {
    pointerId: 1,
    clientX: 0,
    clientY: 0,
    pointerType: "mouse",
  });
  fire("pointermove", {
    pointerId: 1,
    clientX: 10,
    clientY: 0,
    pointerType: "mouse",
  });
  expect(calls.mouseLook).toEqual([[5, -2]]);
  expect(calls.grab).toEqual([]);
});

test("detach removes every listener and releases the pointer lock", () => {
  const { fire, lock, mouseMove, wheel, calls, detach, ownerDocument } =
    harness();
  lock(true);
  detach();
  expect(ownerDocument.pointerLockElement).toBeNull();
  lock(true);
  fire("pointerdown", { pointerId: 1, clientX: 0, clientY: 0 });
  fire("pointermove", { pointerId: 1, clientX: 10, clientY: 0 });
  wheel(-100);
  mouseMove(5, 0);
  expect(calls.grab).toEqual([]);
  expect(calls.mouseLook).toEqual([]);
  expect(calls.press).toBe(0);
  expect(calls.wheel).toEqual([]);
});

test("a finger held still is a long press, and its release is no tap", () => {
  const { fire, calls, contextMenu } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 200 });
  // the browser's own long-press menu belongs to the gesture now
  expect(contextMenu()).toBe(true);
  elapse(LONG_PRESS_MS - 1);
  expect(calls.longPress).toEqual([]);
  elapse(1);
  expect(calls.longPress).toEqual([[-0.5, 0.5]]);
  fire("pointerup", {
    pointerId: 1,
    clientX: 100,
    clientY: 200,
    timeStamp: 100,
  });
  expect(calls.tap).toEqual([]);
  expect(calls.doubleTap).toEqual([]);
  // the next quick tap is a tap again
  fire("pointerdown", {
    pointerId: 2,
    clientX: 100,
    clientY: 200,
    timeStamp: 1000,
  });
  fire("pointerup", {
    pointerId: 2,
    clientX: 100,
    clientY: 200,
    timeStamp: 1100,
  });
  elapse(300);
  expect(calls.tap).toHaveLength(1);
});

test("a tap just before a long press elsewhere asks first, not after it", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 200, clientY: 400 });
  fire("pointerup", {
    pointerId: 1,
    clientX: 200,
    clientY: 400,
    timeStamp: 80,
  });
  fire("pointerdown", {
    pointerId: 2,
    clientX: 100,
    clientY: 200,
    timeStamp: 200,
  });
  elapse(LONG_PRESS_MS);
  expect(calls.longPress).toHaveLength(1);
  expect(calls.tap).toHaveLength(1);
  fire("pointerup", {
    pointerId: 2,
    clientX: 100,
    clientY: 200,
    timeStamp: 900,
  });
  elapse();
  expect(calls.tap).toHaveLength(1);
});

test("a mouse held still is no long press: the desktop asks by a click", () => {
  const { fire, calls } = harness();
  fire("pointerdown", {
    pointerId: 1,
    clientX: 100,
    clientY: 200,
    pointerType: "mouse",
  });
  elapse();
  fire("pointermove", {
    pointerId: 1,
    clientX: 160,
    clientY: 200,
    pointerType: "mouse",
  });
  expect(calls.longPress).toEqual([]);
  expect(calls.drag).toHaveLength(1);
});

test("moving or a second finger cancels a long press", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 200 });
  fire("pointermove", { pointerId: 1, clientX: 140, clientY: 200 });
  elapse();
  fire("pointerup", { pointerId: 1, clientX: 140, clientY: 200 });
  fire("pointerdown", { pointerId: 2, clientX: 100, clientY: 200 });
  fire("pointerdown", { pointerId: 3, clientX: 200, clientY: 200 });
  elapse();
  expect(calls.longPress).toEqual([]);
});

test("a pointer the browser cancels is no tap, nor the first of a double", () => {
  const { fire, calls } = harness();
  fire("pointerdown", { pointerId: 1, clientX: 200, clientY: 400 });
  fire("pointercancel", {
    pointerId: 1,
    clientX: 200,
    clientY: 400,
    timeStamp: 80,
  });
  expect(calls.tap).toHaveLength(0);
  // a quick tap right after is a single tap
  fire("pointerdown", { pointerId: 2, clientX: 200, clientY: 400 });
  fire("pointerup", {
    pointerId: 2,
    clientX: 200,
    clientY: 400,
    timeStamp: 200,
  });
  elapse(300);
  expect(calls.tap).toHaveLength(1);
  expect(calls.doubleTap).toHaveLength(0);
});
