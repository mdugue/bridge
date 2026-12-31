import { expect, test } from "bun:test";
import { attachKeyboardControls } from "./keyboard-controls";
import type { KeyboardActions, KeyboardTargets } from "./keyboard-controls";

interface FiredKey {
  altKey?: boolean;
  code: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
  target?: unknown;
}

/**
 * DOM-free harness: fake document/window that record the listeners the
 * adapter registers, so a test can replay key events against them.
 */
function harness() {
  const handlers = new Map<string, (e: never) => void>();
  const listenerApi = {
    addEventListener: (type: string, fn: (e: never) => void) =>
      handlers.set(type, fn),
    removeEventListener: (type: string) => handlers.delete(type),
  };
  const state = { hidden: false };
  const targets = {
    document: {
      ...listenerApi,
      get hidden() {
        return state.hidden;
      },
    },
    window: listenerApi,
  } as unknown as KeyboardTargets;

  const calls: string[] = [];
  const actions: KeyboardActions = {
    press: (code) => {
      calls.push(`press:${code}`);
    },
    release: (code) => {
      calls.push(`release:${code}`);
    },
    releaseAll: () => {
      calls.push("releaseAll");
    },
    back: () => {
      calls.push("back");
    },
    north: () => {
      calls.push("north");
    },
    cycleStyle: () => {
      calls.push("cycleStyle");
    },
    demolish: () => {
      calls.push("demolish");
    },
    inquire: () => {
      calls.push("inquire");
    },
    toggleMode: () => {
      calls.push("toggleMode");
    },
    toggleModel: () => {
      calls.push("toggleModel");
    },
    viewpoint: (index) => {
      calls.push(`viewpoint:${index}`);
    },
  };
  const detach = attachKeyboardControls(targets, actions);
  const fire = (type: string, e: FiredKey | Record<string, never> = {}) =>
    handlers.get(type)?.({ repeat: false, target: null, ...e } as never);
  return { calls, detach, fire, state };
}

test("a movement key presses and releases; one-shots fire on their key", () => {
  const { fire, calls } = harness();
  fire("keydown", { code: "KeyW" });
  fire("keyup", { code: "KeyW" });
  fire("keydown", { code: "KeyR" });
  fire("keydown", { code: "KeyF" });
  fire("keydown", { code: "KeyV" });
  fire("keydown", { code: "KeyI" });
  fire("keydown", { code: "KeyM" });
  expect(calls).toEqual([
    "press:KeyW",
    "release:KeyW",
    "press:KeyR",
    "demolish",
    "press:KeyF",
    "toggleMode",
    "press:KeyV",
    "cycleStyle",
    "press:KeyI",
    "inquire",
    "press:KeyM",
    "toggleModel",
  ]);
});

test("a browser chord (Cmd/Ctrl+V, +F, +R) fires no one-shot", () => {
  const { fire, calls } = harness();
  fire("keydown", { code: "KeyV", metaKey: true });
  fire("keydown", { code: "KeyV", ctrlKey: true });
  fire("keydown", { code: "KeyF", metaKey: true });
  fire("keydown", { code: "KeyR", ctrlKey: true });
  expect(calls.filter((c) => !c.startsWith("press:"))).toEqual([]);
});

test("Ctrl+C copies: it presses no movement key (C sinks, a press ends a glide)", () => {
  const { fire, calls } = harness();
  fire("keydown", { code: "KeyC", ctrlKey: true });
  fire("keydown", { code: "KeyS", ctrlKey: true });
  expect(calls).toEqual([]);
  // Alt is the scene's own modifier (Alt + wheel zooms): the keys still move
  fire("keydown", { code: "KeyW", altKey: true });
  expect(calls).toEqual(["press:KeyW"]);
});

test("a ⌘ chord never holds a movement key (macOS sends it no keyup)", () => {
  const { fire, calls } = harness();
  fire("keydown", { code: "KeyA", metaKey: true });
  expect(calls).toEqual([]);
  // W held first, then ⌘ pressed and released: W's keyup never comes
  fire("keydown", { code: "KeyW" });
  fire("keyup", { code: "MetaLeft" });
  expect(calls).toContain("releaseAll");
});

test("auto-repeat never re-fires a one-shot", () => {
  const { fire, calls } = harness();
  fire("keydown", { code: "KeyR" });
  fire("keydown", { code: "KeyR", repeat: true });
  fire("keydown", { code: "KeyR", repeat: true });
  expect(calls.filter((c) => c === "demolish")).toHaveLength(1);
});

test("keys typed into a text field are the HUD's, but their release still reaches movement", () => {
  const { fire, calls } = harness();
  const input = { matches: (s: string) => s.includes("input") };
  fire("keydown", { code: "KeyW", target: input });
  fire("keydown", { code: "KeyF", target: { isContentEditable: true } });
  fire("keyup", { code: "KeyW", target: input });
  expect(calls).toEqual(["release:KeyW"]);
});

test("the arrows step a focused slider or tab, not the camera; elsewhere they walk", () => {
  const { fire, calls } = harness();
  const slider = { closest: (s: string) => (s.includes("slider") ? {} : null) };
  fire("keydown", { code: "ArrowLeft", target: slider });
  // other keys on that slider still walk
  fire("keydown", { code: "KeyW", target: slider });
  fire("keydown", { code: "ArrowUp", target: { closest: () => null } });
  expect(calls).toEqual(["press:KeyW", "press:ArrowUp"]);
});

/** A focused element matching these selectors (a stand-in for the DOM). */
const focused = (...matches: string[]) => ({
  closest: (selectors: string) =>
    selectors.split(",").some((s) => matches.includes(s.trim())) ? {} : null,
});

test("a toggle group's item keeps its arrows; a toolbar's plain button does not", () => {
  const { fire, calls } = harness();
  // walk/fly/Modell in the panel: its arrows move between the items
  fire("keydown", {
    code: "ArrowRight",
    target: focused("[data-group-item]", "[role=group] button"),
  });
  // the HUD's toolbar after a click on Modell: the arrows still pan
  fire("keydown", {
    code: "ArrowLeft",
    target: focused("[role=toolbar] button", "button"),
  });
  expect(calls).toEqual(["press:ArrowLeft"]);
});

test("among the stand-ins over the canvas, typing spells a name: W, I or 1 do nothing to the scene", () => {
  const { fire, calls } = harness();
  const standIn = focused("[data-keys-own]");
  fire("keydown", { code: "KeyW", target: standIn });
  fire("keydown", { code: "KeyI", target: standIn });
  fire("keydown", { code: "Digit1", target: standIn });
  fire("keyup", { code: "KeyW", target: standIn });
  expect(calls).toEqual(["release:KeyW"]);
});

test("losing focus or being hidden releases every key", () => {
  const { fire, calls, state } = harness();
  fire("blur");
  fire("visibilitychange");
  state.hidden = true;
  fire("visibilitychange");
  expect(calls).toEqual(["releaseAll", "releaseAll"]);
});

test("detach removes every listener", () => {
  const { fire, calls, detach, state } = harness();
  detach();
  state.hidden = true;
  fire("keydown", { code: "KeyW" });
  fire("keyup", { code: "KeyW" });
  fire("visibilitychange");
  fire("blur");
  expect(calls).toEqual([]);
});

test("the digit keys glide to the numbered viewpoints, not with a modifier", () => {
  const { fire, calls } = harness();
  fire("keydown", { code: "Digit1" });
  fire("keydown", { code: "Digit9" });
  fire("keydown", { code: "Digit0" });
  fire("keydown", { code: "Digit2", ctrlKey: true });
  fire("keydown", { code: "Digit3", repeat: true });
  expect(calls.filter((c) => c.startsWith("viewpoint"))).toEqual([
    "viewpoint:0",
    "viewpoint:8",
  ]);
});

test("N turns north and Backspace goes back; Space on a button is the button's", () => {
  const { fire, calls } = harness();
  fire("keydown", { code: "KeyN" });
  fire("keydown", { code: "Backspace" });
  expect(calls).toContain("north");
  expect(calls).toContain("back");
  calls.length = 0;
  const button = { closest: (s: string) => (s.includes("button") ? {} : null) };
  fire("keydown", { code: "Space", target: button });
  expect(calls).toEqual([]);
  fire("keydown", { code: "KeyW", target: button });
  expect(calls).toEqual(["press:KeyW"]);
});
