/**
 * Which press over the canvas draws the stand-ins' lasso (ADR 0065): a
 * mouse's primary button with Shift alone, on the canvas itself, while no
 * key of the walk is held — Shift with W is the sprint, and a drag then
 * still steers. The canvas's own gestures (touch-controls.ts) and the
 * lasso (stand-ins-primitive.ts) ask the same question here;
 * keyboard-controls.ts says which keys are held.
 */

/** The keys the walk holds now (codes), modifiers left out. */
const held = new Set<string>();

const MODIFIERS = new Set([
  "ShiftLeft",
  "ShiftRight",
  "AltLeft",
  "AltRight",
  "ControlLeft",
  "ControlRight",
  "MetaLeft",
  "MetaRight",
]);

/** A key the walk took went down, or came up. */
export function holdKey(code: string, down: boolean): void {
  if (MODIFIERS.has(code)) {
    return;
  }
  if (down) {
    held.add(code);
  } else {
    held.delete(code);
  }
}

/** Every key was let go (the window lost focus). */
export function dropKeys(): void {
  held.clear();
}

/** Whether a press is the lasso's, not a look's. */
export function isLassoPress(event: PointerEvent): boolean {
  return (
    event.pointerType === "mouse" &&
    event.button === 0 &&
    event.shiftKey &&
    !(event.ctrlKey || event.metaKey || event.altKey) &&
    held.size === 0
  );
}
