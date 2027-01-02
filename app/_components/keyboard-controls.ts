/**
 * The keyboard adapter: turns key events into camera-pose calls and the
 * one-shot actions (demolish, walk/fly, Modell, the picture style, the
 * inquiry mode, the numbered viewpoints). The event targets are injected so the adapter
 * runs against a fake document in unit tests.
 */
import { dropKeys, holdKey } from "./lasso-press";

export interface KeyboardActions {
  /** Backspace — back to the view before the last jump */
  back: () => void;
  /** V — the next picture style (pastel → comic → noir → Sin City → Papier) */
  cycleStyle: () => void;
  /** R — demolish the building under the pointer (the centre without one) */
  demolish: () => void;
  /** I — asks what stands under the pointer, or at the centre ("Befragen",
   *  ADR 0042); Shift+I adds it to what is picked (`add`) */
  inquire: (add?: boolean) => void;
  /** N — turns the view north */
  north: () => void;
  press: (code: string) => void;
  release: (code: string) => void;
  /** every held key is dropped: the window lost focus or was hidden */
  releaseAll: () => void;
  /** F — walk <-> fly (out of Modell: fly) */
  toggleMode: () => void;
  /** M — into Modell, the parallel view (plan 055), and back */
  toggleModel: () => void;
  /** 1–9 — glide to the site's n-th viewpoint (0-based index) */
  viewpoint: (index: number) => void;
}

export interface KeyboardTargets {
  document: Pick<
    Document,
    "addEventListener" | "hidden" | "removeEventListener"
  >;
  window: Pick<Window, "addEventListener" | "removeEventListener">;
}

const ONE_SHOTS = new Map<
  string,
  | "back"
  | "cycleStyle"
  | "demolish"
  | "inquire"
  | "north"
  | "toggleMode"
  | "toggleModel"
>([
  ["Backspace", "back"],
  ["KeyI", "inquire"],
  ["KeyR", "demolish"],
  ["KeyF", "toggleMode"],
  ["KeyM", "toggleModel"],
  ["KeyN", "north"],
  ["KeyV", "cycleStyle"],
]);

/** Digit1…Digit9 → 0…8; anything else → null. */
function viewpointIndexOf(code: string): number | null {
  const match = /^Digit(?<digit>[1-9])$/u.exec(code);
  return match ? Number(match.groups?.digit) - 1 : null;
}

/** True for a key event aimed at a text field — the HUD owns those keys. */
export function isTextEntry(target: EventTarget | null): boolean {
  const el = target as {
    isContentEditable?: boolean;
    matches?: (selector: string) => boolean;
  } | null;
  return (
    el?.isContentEditable === true ||
    el?.matches?.("input, textarea, select") === true
  );
}

/**
 * True for a key the focused control uses itself: the arrows on a slider,
 * a tab, a radio or a toggle group's item in the panel — they step that
 * control, they do not also walk or turn. A plain button keeps them, even
 * in a group of the HUD's rail (which steps nothing): clicking Modell
 * there must not stop the arrows panning it. Space is any focused button's:
 * it presses the button, it does not also climb.
 */
export function isControlKey(
  code: string,
  target: EventTarget | null
): boolean {
  const el = target as { closest?: (selector: string) => unknown } | null;
  if (code === "Space") {
    return (
      el?.closest?.(
        "button, a, summary, [role=button], [role=switch], [role=tab], [role=radio], [role=option], [role=menuitem]"
      ) != null
    );
  }
  return (
    code.startsWith("Arrow") &&
    el?.closest?.(
      "[role=slider], [role=tab], [role=radio], [role=option], [role=menuitem], [data-group-item]"
    ) != null
  );
}

/**
 * True for a key aimed inside a part that owns every key: the stand-ins
 * over the canvas (stand-ins.tsx), whose typing finds a place by its name
 * — W, A, S and D there spell, they do not walk.
 */
function ownsKeys(target: EventTarget | null): boolean {
  const el = target as { closest?: (selector: string) => unknown } | null;
  return el?.closest?.("[data-keys-own]") != null;
}

/** Whether a key press is free for a shortcut of the scene or its HUD:
 *  not held, not typed, not one the part it is aimed at takes itself. */
export const isFreeKey = (
  e: Pick<KeyboardEvent, "code" | "repeat" | "target">
): boolean =>
  !(
    e.repeat ||
    isTextEntry(e.target) ||
    isControlKey(e.code, e.target) ||
    ownsKeys(e.target)
  );

export function attachKeyboardControls(
  { document, window }: KeyboardTargets,
  actions: KeyboardActions
): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    // Held keys auto-repeat. Movement doesn't care (the key set is
    // idempotent), but the one-shot actions must fire once per press —
    // holding R used to re-parse the whole tile on every repeat.
    if (!isFreeKey(e)) {
      return;
    }
    // macOS browsers send no keyup for a key released while ⌘ is down, so a
    // ⌘ chord (⌘A, ⌘E, ⌘W) must not press a movement key it never releases.
    if (e.metaKey) {
      return;
    }
    // A Ctrl chord belongs to the browser, movement keys included: Ctrl+C
    // copies a card's text, it does not sink the camera and end the glide
    // an answer started.
    if (e.ctrlKey) {
      return;
    }
    actions.press(e.code);
    holdKey(e.code, true);
    // Alt is the scene's own modifier (Alt + wheel zooms, Alt + drag
    // turns): the keys still move under it, but a chord with it (as with
    // Ctrl: +V pastes, +F finds, +R reloads) fires no one-shot.
    if (e.altKey) {
      return;
    }
    const shot = ONE_SHOTS.get(e.code);
    if (shot === "inquire") {
      actions.inquire(e.shiftKey);
    } else if (shot) {
      actions[shot]();
    }
    const view = viewpointIndexOf(e.code);
    if (view !== null) {
      actions.viewpoint(view);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    // Always release: the press may have landed on the canvas while the
    // release lands in a text field the user clicked into meanwhile.
    // Releasing a key that was never pressed is a no-op.
    actions.release(e.code);
    holdKey(e.code, false);
    // A key held before ⌘ went down gets no keyup either (macOS).
    if (e.code === "MetaLeft" || e.code === "MetaRight") {
      actions.releaseAll();
      dropKeys();
    }
  };
  // A keyup delivered to another window (Alt-Tab, a native dialog) would
  // leave the key held forever and the camera walking on its own.
  const onBlur = () => {
    actions.releaseAll();
    dropKeys();
  };
  const onVisibility = () => {
    if (document.hidden) {
      onBlur();
    }
  };
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("blur", onBlur);
  return () => {
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("keyup", onKeyUp);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("blur", onBlur);
  };
}
