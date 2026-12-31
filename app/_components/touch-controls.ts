import {
  DOUBLE_TAP_MAX_DELAY_MS,
  isDoubleTap,
  pairIntent,
} from "@/lib/city/touch";
import type { PairIntent, TapSample } from "@/lib/city/touch";
import type { GripStep, Ndc } from "./camera-grip";
import { isLassoPress } from "./lasso-press";

/**
 * The canvas's gestures via Pointer Events, for touch AND mouse; what they
 * do to the view is the scene's (scene-gestures.ts, ADR 0071):
 *  - a press (`onPress`): whatever moves by itself stops
 *  - one pointer dragging takes hold where it came down (`onGrab`, the
 *    first hand), moves (`onDrag`) and lets go (`onRelease`, with how long
 *    it had stood still: a moving hand lets the view coast)
 *  - a right-button drag, or Ctrl/⌘ + drag, is the second hand of the same
 *  - two fingers (`onPair…`): their middle, spread and twist, and what
 *    they mean (`pairIntent`); the finger left over drags on
 *  - a left-button drag with Shift: nothing here — it draws the stand-ins'
 *    selection rectangle over the canvas (stand-ins-primitive.ts); its
 *    click without a drag is still a Shift+click
 *  - mouse wheel / trackpad pinch (Safari's gesture events too): a zoom;
 *    with Alt, the lens (FOV); the pointer's NDC comes along — the move
 *    heads for what is under the pointer, as a map zooms about the cursor
 *  - the mouse cursor is a hand: open over the canvas, closed while it
 *    drags (the grab convention of maps and Street View)
 *  - a single tap or click: `onTap`, with the pointer's type; it asks what
 *    is there. A click asks at once, a tap waits out the double tap.
 *  - double-tap / double-click: travel to the tapped spot
 *  - a long press (one finger or pen held still for LONG_PRESS_MS):
 *    `onLongPress` — asks too; the release after it is no tap. Not for the
 *    mouse: a desktop drag often starts with a pause.
 *  - pointer lock (immersive mode, opt-in via `lockPointer`): mouse motion
 *    is mouse-look; Esc exits natively. Clicks/drags are ignored meanwhile.
 * The element must have `touch-action: none` so the browser doesn't consume
 * the gestures.
 */

/** One step of a drag, and whether Shift is held (Modell's tilt). */
export interface DragStep extends GripStep {
  shift: boolean;
}

/** One step of two fingers. */
export interface PairStep extends Ndc {
  /** CSS px their middle moved since the last step */
  dx: number;
  dy: number;
  /** ln(distance ratio) since the last step, > 0: spreading */
  zoom: number;
  /** rad they turned since the last step (counter-clockwise on screen) */
  twist: number;
  /** what the gesture means; null while that is open */
  intent: PairIntent | null;
}

export interface TouchControlsCallbacks {
  /** a pointer came down on the canvas */
  onPress: () => void;
  /** a drag begins, at the point it came down on */
  onGrab: (at: Ndc, hand: "first" | "second") => void;
  onDrag: (step: DragStep) => void;
  /** the drag ended, `stillMs` after its last move */
  onRelease: (stillMs: number) => void;
  onPairStart: (at: Ndc) => void;
  onPair: (step: PairStep) => void;
  onPairEnd: () => void;
  /** ndc coordinates of the tap (-1..1, three.js raycaster convention) */
  onDoubleTap: (ndcX: number, ndcY: number) => void;
  /** one finger or pen held still for LONG_PRESS_MS, in ndc */
  onLongPress?: (ndcX: number, ndcY: number) => void;
  /** a single tap or click, in ndc, and what made it: "mouse" (before any
   *  double click), "touch" or "pen" (once no second tap came); `shift`:
   *  the click held Shift (it adds to what is picked) */
  onTap?: (
    ndcX: number,
    ndcY: number,
    pointerType: string,
    shift?: boolean
  ) => void;
  /** pointer-locked mouse motion in CSS pixels */
  onMouseLook: (dxPx: number, dyPx: number) => void;
  /**
   * The wheel (or a trackpad pinch) as a zoom, in the pinch's units:
   * ln(zoom ratio), > 0 moves nearer; the pointer in NDC
   */
  onWheelDolly: (amount: number, ndcX: number, ndcY: number) => void;
  /** one Alt+wheel notch, as a pinch-style ratio: > 1 zooms in */
  onWheelZoom: (ratio: number) => void;
}

/** All the page's pointer tells the scene (scene-host.ts): the gestures
 *  above, and what the mouse points at while no button is down. */
export interface ScenePointer extends TouchControlsCallbacks {
  /** its place on the canvas (NDC), a few times a second; null: gone */
  onHover: (at: { x: number; y: number } | null) => void;
}

/** FOV factor per Alt+wheel notch. */
const WHEEL_ZOOM_STEP = 1.05;
/**
 * px of wheel travel per dolly unit (ln ratio): a mouse notch (≈ 100 px)
 * is a tenth of a pinch to twice the finger distance…
 */
const WHEEL_PX_PER_UNIT = 700;
/**
 * …and a trackpad pinch (a wheel event with ctrlKey, in browsers' small
 * zoom deltas) about as quick as a pinch on glass.
 */
const TRACKPAD_PINCH_PX_PER_UNIT = 100;
/** One wheel event never pushes further than this (a flung trackpad). */
const MAX_WHEEL_UNITS = 0.5;
/** px per line / page, for wheels that do not report pixels. */
const LINE_PX = 16;
const PAGE_PX = 800;

/** Pixels per unit of a wheel event's delta in its `deltaMode`. */
function wheelUnitPx(deltaMode: number): number {
  if (deltaMode === 1) {
    return LINE_PX;
  }
  return deltaMode === 2 ? PAGE_PX : 1;
}

/**
 * Safari's trackpad pinch (it sends no ctrl+wheel): the gesture's scale
 * since it began, at the pointer. Not in TypeScript's DOM types.
 */
interface GestureEventLike extends UIEvent {
  clientX: number;
  clientY: number;
  scale: number;
}

/** A press that moved this far drags and is no tap any more (CSS px): a
 *  mouse is steady, a finger rolls. */
const MOUSE_SLOP_PX = 4;
const TOUCH_SLOP_PX = 10;
const TAP_MAX_DURATION_MS = 350;
/** A press held this long without moving past the slop is a long press. */
export const LONG_PRESS_MS = 450;

interface PointerState {
  /** the right button's or a Ctrl drag's hand */
  hand: "first" | "second";
  /** a Shift + left-button mouse drag: the lasso's, no hand's */
  lasso: boolean;
  /** CSS px it may move and still be a tap */
  slop: number;
  startTime: number;
  startX: number;
  startY: number;
  /** when it was last heard of */
  time: number;
  x: number;
  y: number;
}

export interface TouchControls {
  detach: () => void;
  /** Enters immersive mouse-look (desktop); the browser exits it on Esc. */
  lockPointer: () => void;
}

/** The right button, or Ctrl/⌘ with the primary one (a Mac's one button). */
const isSecondHand = (e: PointerEvent): boolean =>
  e.pointerType === "mouse" && (e.button === 2 || e.ctrlKey || e.metaKey);

export function attachTouchControls(
  element: HTMLElement,
  callbacks: TouchControlsCallbacks
): TouchControls {
  const pointers = new Map<number, PointerState>();
  /** the two fingers' line at the last step, and what they did so far */
  let pair: {
    angle: number;
    distance: number;
    intent: PairIntent | null;
    mid: { x: number; y: number };
    so: { rise: number; spread: number; twist: number };
  } | null = null;
  /** when the drag that has hold of the city last moved; null: none has */
  let movedAt: number | null = null;
  /** a right-button drag just ended: its context menu is no menu */
  let secondEndedAt = Number.NEGATIVE_INFINITY;
  let dragged = false;
  let lastTap: TapSample | null = null;
  /** a finger's tap waiting for a second one */
  let waiting: {
    fire: () => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  let pressTimer: ReturnType<typeof setTimeout> | null = null;
  // The release that ends a long press is not a tap.
  let longPressed = false;

  const ndcOf = (clientX: number, clientY: number): [number, number] => {
    const rect = element.getBoundingClientRect();
    return [
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
    ];
  };

  const at = (clientX: number, clientY: number): Ndc => {
    const [x, y] = ndcOf(clientX, clientY);
    return { x, y };
  };

  /** The waiting tap is dropped (a second one came, or a drag), or counts. */
  const settleTap = (counts: boolean) => {
    if (waiting) {
      clearTimeout(waiting.timer);
      const { fire } = waiting;
      waiting = null;
      if (counts) {
        fire();
      }
    }
  };

  const cancelPress = () => {
    if (pressTimer !== null) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  const armPress = (state: PointerState) => {
    cancelPress();
    if (!callbacks.onLongPress) {
      return;
    }
    pressTimer = setTimeout(() => {
      pressTimer = null;
      if (pointers.size === 1 && !dragged) {
        longPressed = true;
        callbacks.onLongPress?.(...ndcOf(state.startX, state.startY));
      }
    }, LONG_PRESS_MS);
  };

  const locked = () => element.ownerDocument.pointerLockElement === element;

  /** The hand: closed while a mouse button drags, else open. */
  const setGrabbing = (grabbing: boolean) => {
    element.style.cursor = grabbing ? "grabbing" : "grab";
  };
  setGrabbing(false);

  const acceptsPointer = (e: PointerEvent): boolean => {
    if (e.pointerType === "touch" || e.pointerType === "pen") {
      return true;
    }
    // Mouse: primary or secondary button, never while pointer-locked
    // (immersive).
    return !locked() && (e.button === 0 || e.button === 2);
  };

  const grab = (state: PointerState) => {
    movedAt = state.time;
    callbacks.onGrab(at(state.startX, state.startY), state.hand);
    state.x = state.startX;
    state.y = state.startY;
  };

  const letGo = (stillMs: number) => {
    if (movedAt !== null) {
      movedAt = null;
      callbacks.onRelease(stillMs);
    }
  };

  /** the two pointers' line: its angle, length and midpoint (client px) */
  const pairOf = () => {
    const [a, b] = [...pointers.values()];
    return {
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      distance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  };

  /**
   * Re-anchors the gesture whenever the number of pointers changes. A pair
   * is measured from the moment it is one: when a third finger lifts, the
   * two left would else keep measuring against another pair's distance and
   * the view would jump. The one finger a pair leaves drags on from where
   * it is.
   */
  const anchor = () => {
    if (pair) {
      pair = null;
      callbacks.onPairEnd();
    }
    if (pointers.size === 2) {
      // (the first finger's drag ends here, without a swing)
      letGo(Number.POSITIVE_INFINITY);
      pair = {
        ...pairOf(),
        intent: null,
        so: { rise: 0, spread: 0, twist: 0 },
      };
      callbacks.onPairStart(at(pair.mid.x, pair.mid.y));
    }
    for (const state of pointers.values()) {
      state.startX = state.x;
      state.startY = state.y;
    }
  };

  const pairMoved = () => {
    if (!pair) {
      return;
    }
    const now = pairOf();
    const { so } = pair;
    const dx = now.mid.x - pair.mid.x;
    const dy = now.mid.y - pair.mid.y;
    const zoom = Math.log(now.distance / pair.distance);
    // wrapped to the short way round; y points down on the screen
    const turned = pair.angle - now.angle;
    const twist = Math.atan2(Math.sin(turned), Math.cos(turned));
    so.rise += dy;
    so.spread += zoom;
    so.twist += twist;
    pair = { ...now, so, intent: pair.intent ?? pairIntent(so) };
    callbacks.onPair({
      ...at(now.mid.x, now.mid.y),
      dx,
      dy,
      zoom,
      twist,
      intent: pair.intent,
    });
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!acceptsPointer(e)) {
      return;
    }
    try {
      element.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events (tests) carry pointer ids unknown to the browser.
    }
    callbacks.onPress();
    pointers.set(e.pointerId, {
      hand: isSecondHand(e) ? "second" : "first",
      lasso: isLassoPress(e),
      slop: e.pointerType === "mouse" ? MOUSE_SLOP_PX : TOUCH_SLOP_PX,
      startTime: e.timeStamp,
      startX: e.clientX,
      startY: e.clientY,
      time: e.timeStamp,
      x: e.clientX,
      y: e.clientY,
    });
    dragged = pointers.size > 1 ? true : dragged;
    if (e.pointerType === "mouse") {
      setGrabbing(true);
    }
    if (waiting) {
      // this press may make it a double tap: it settles when it is over
      clearTimeout(waiting.timer);
    }
    cancelPress();
    if (pointers.size > 1) {
      settleTap(false);
      anchor();
      return;
    }
    longPressed = false;
    const pressed = pointers.get(e.pointerId);
    if (pressed && e.pointerType !== "mouse") {
      armPress(pressed);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const state = pointers.get(e.pointerId);
    if (!state) {
      return;
    }
    if (
      !dragged &&
      Math.hypot(e.clientX - state.startX, e.clientY - state.startY) >
        state.slop
    ) {
      dragged = true;
      cancelPress();
      settleTap(false);
    }
    if (pointers.size === 1 && dragged && !state.lasso) {
      if (movedAt === null) {
        grab(state);
      }
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      const ms = e.timeStamp - (movedAt ?? e.timeStamp);
      if (dx !== 0 || dy !== 0) {
        movedAt = e.timeStamp;
        callbacks.onDrag({
          ...at(e.clientX, e.clientY),
          dx,
          dy,
          ms,
          shift: e.shiftKey,
        });
      }
    }
    state.x = e.clientX;
    state.y = e.clientY;
    state.time = e.timeStamp;
    if (pointers.size === 2) {
      pairMoved();
    }
  };

  const onTapEnd = (e: PointerEvent) => {
    const tap: TapSample = { timeMs: e.timeStamp, x: e.clientX, y: e.clientY };
    const [ndcX, ndcY] = ndcOf(e.clientX, e.clientY);
    const { pointerType, shiftKey } = e;
    const fire = () => callbacks.onTap?.(ndcX, ndcY, pointerType, shiftKey);
    const double = isDoubleTap(lastTap, tap);
    settleTap(!double);
    lastTap = double ? null : tap;
    if (pointerType === "mouse") {
      fire();
    }
    if (double) {
      callbacks.onDoubleTap(ndcX, ndcY);
    } else if (pointerType !== "mouse") {
      waiting = {
        fire,
        timer: setTimeout(() => settleTap(true), DOUBLE_TAP_MAX_DELAY_MS),
      };
    }
  };

  const onPointerEnd = (e: PointerEvent) => {
    const state = pointers.get(e.pointerId);
    if (!state) {
      return;
    }
    // the browser took the pointer (a system gesture, palm rejection), or
    // the stand-ins' lasso did: the press is over, but it was no tap — nor
    // the first of a double — and no swing
    const taken = e.type !== "pointerup";
    pointers.delete(e.pointerId);
    cancelPress();
    letGo(
      taken ? Number.POSITIVE_INFINITY : e.timeStamp - (movedAt ?? e.timeStamp)
    );
    anchor();
    if (pointers.size > 0) {
      return;
    }
    setGrabbing(false);
    if (state.hand === "second") {
      secondEndedAt = e.timeStamp;
    }
    const isTap =
      !(dragged || longPressed || taken) &&
      state.hand === "first" &&
      e.timeStamp - state.startTime <= TAP_MAX_DURATION_MS;
    dragged = false;
    if (isTap) {
      onTapEnd(e);
      return;
    }
    // a tap before it (one that waited for this one) was a tap
    settleTap(!taken);
    if (taken) {
      lastTap = null;
    }
  };

  /**
   * Where a wheel or a trackpad pinch points: the pointer, or the centre
   * while it is locked (its client position then stays where the lock
   * began, and the crosshair is what aims).
   */
  const aimOf = (clientX: number, clientY: number): [number, number] =>
    locked() ? [0, 0] : ndcOf(clientX, clientY);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (e.deltaY === 0) {
      return;
    }
    if (e.altKey) {
      callbacks.onWheelZoom(
        e.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP
      );
      return;
    }
    const px = e.deltaY * wheelUnitPx(e.deltaMode);
    const units =
      -px / (e.ctrlKey ? TRACKPAD_PINCH_PX_PER_UNIT : WHEEL_PX_PER_UNIT);
    callbacks.onWheelDolly(
      Math.min(Math.max(units, -MAX_WHEEL_UNITS), MAX_WHEEL_UNITS),
      ...aimOf(e.clientX, e.clientY)
    );
  };

  // Safari's trackpad pinch: its own events, in place of a ctrl+wheel. On
  // an iPhone they come alongside the touch pointers, which already pinch —
  // those win (a trackpad's pinch has no pointer down).
  let gestureScale = 1;
  const onGestureStart = (e: Event) => {
    e.preventDefault();
    gestureScale = 1;
  };
  const onGestureChange = (e: Event) => {
    e.preventDefault();
    const g = e as GestureEventLike;
    if (pointers.size > 0 || !(g.scale > 0)) {
      return;
    }
    const units = Math.log(g.scale / gestureScale);
    gestureScale = g.scale;
    callbacks.onWheelDolly(
      Math.min(Math.max(units, -MAX_WHEEL_UNITS), MAX_WHEEL_UNITS),
      ...aimOf(g.clientX, g.clientY)
    );
  };

  // While locked, every mouse event targets the locked element and carries
  // only relative motion.
  const onMouseMove = (e: MouseEvent) => {
    if (locked()) {
      callbacks.onMouseLook(e.movementX, e.movementY);
    }
  };

  // A held finger opens the browser's context menu (Android) or callout
  // (iOS) on the canvas: the long press owns that gesture.
  const onContextMenu = (e: Event) => {
    // (a right-button drag ends on the menu on Windows: it fires after the
    // release)
    if (pointers.size > 0 || longPressed || e.timeStamp - secondEndedAt < 400) {
      e.preventDefault();
    }
  };

  // A press whose capture another element took (the stand-ins' lasso as
  // it sets off) ends here: no pointerup would come. Pointer lock takes
  // it too, and the locked look goes on.
  const onLostCapture = (e: PointerEvent) => {
    if (!locked()) {
      onPointerEnd(e);
    }
  };

  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("contextmenu", onContextMenu);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", onPointerEnd);
  element.addEventListener("pointercancel", onPointerEnd);
  element.addEventListener("lostpointercapture", onLostCapture);
  element.addEventListener("wheel", onWheel, { passive: false });
  element.addEventListener("gesturestart", onGestureStart);
  element.addEventListener("gesturechange", onGestureChange);
  element.addEventListener("mousemove", onMouseMove);

  return {
    lockPointer: () => {
      element.requestPointerLock()?.catch(() => {
        // Rejects outside a user gesture or when the browser denies it; the
        // viewer then simply stays in grab-look, so there is nothing to report.
      });
    },
    detach: () => {
      cancelPress();
      settleTap(false);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("contextmenu", onContextMenu);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerEnd);
      element.removeEventListener("pointercancel", onPointerEnd);
      element.removeEventListener("lostpointercapture", onLostCapture);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("gesturestart", onGestureStart);
      element.removeEventListener("gesturechange", onGestureChange);
      element.style.cursor = "";
      element.removeEventListener("mousemove", onMouseMove);
      if (locked()) {
        element.ownerDocument.exitPointerLock();
      }
    },
  };
}
