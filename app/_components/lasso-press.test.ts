import { afterEach, beforeEach, expect, test } from "bun:test";
import { dropKeys, holdKey, isLassoPress } from "./lasso-press";

// another file's keys may still be held (keyboard-controls tests)
beforeEach(dropKeys);
afterEach(dropKeys);

const press = (mods: Partial<PointerEvent> = {}) =>
  ({
    pointerType: "mouse",
    button: 0,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...mods,
  }) as PointerEvent;

test("Shift with the mouse's primary button lassos; a finger, Ctrl or no Shift does not", () => {
  expect(isLassoPress(press())).toBe(true);
  expect(isLassoPress(press({ shiftKey: false }))).toBe(false);
  expect(isLassoPress(press({ pointerType: "touch" }))).toBe(false);
  expect(isLassoPress(press({ ctrlKey: true }))).toBe(false);
  expect(isLassoPress(press({ button: 2 }))).toBe(false);
});

test("Shift with a walk key held is the sprint: the drag steers, no lasso", () => {
  holdKey("ShiftLeft", true);
  expect(isLassoPress(press())).toBe(true);
  holdKey("KeyW", true);
  expect(isLassoPress(press())).toBe(false);
  holdKey("KeyW", false);
  expect(isLassoPress(press())).toBe(true);
  holdKey("ArrowUp", true);
  dropKeys();
  expect(isLassoPress(press())).toBe(true);
});
