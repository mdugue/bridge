/**
 * What the page's gestures and keys do to the view (ADR 0071), wherever
 * the scene runs: touch-controls.ts and keyboard-controls.ts say what a
 * hand did, this says who it moves. Modell's parallel camera
 * (model-rig.ts) slides, turns and zooms its drawing; walking and flying
 * are camera-pose.ts's, whose grip and zoom know what they hold. Asking,
 * travelling and demolishing are the scene's own (create-app.ts).
 */
import type { CameraPose } from "./camera-pose";
import type { KeyboardActions } from "./keyboard-controls";
import { ZOOM_IN_KEYS, ZOOM_OUT_KEYS } from "./model-rig";
import type { ModelRig } from "./model-rig";
import type { TouchControlsCallbacks } from "./touch-controls";
import { ORBIT_TILT_PER_PX } from "./camera-grip";

/** ln(zoom ratio) one press of a zoom key, and of the HUD's + or −, goes. */
const KEY_ZOOM_UNITS = 0.32;
const BUTTON_ZOOM_UNITS = 0.4;

/** The gestures that move the view; asking and travelling stay out. */
export type ViewTouch = Omit<
  TouchControlsCallbacks,
  "onDoubleTap" | "onLongPress" | "onTap"
>;

/** The keys that move the view. */
export type ViewKeys = Pick<
  KeyboardActions,
  | "back"
  | "north"
  | "press"
  | "release"
  | "releaseAll"
  | "toggleMode"
  | "toggleModel"
>;

export interface SceneGestures {
  touch: ViewTouch;
  keys: ViewKeys;
  /** One press of the HUD's + (1) or − (−1). */
  zoomStep: (way: 1 | -1) => void;
}

export function createSceneGestures(
  pose: CameraPose,
  model: ModelRig
): SceneGestures {
  /** the hand that drags Modell's drawing */
  let hand: "first" | "second" = "first";

  const zoom = (units: number, at?: { x: number; y: number }) => {
    if (model.owns()) {
      model.zoomAt(at ?? model.focusNdc() ?? { x: 0, y: 0 }, Math.exp(units));
    } else {
      pose.dolly(units, at);
    }
  };

  return {
    touch: {
      onPress: () => {
        if (!model.owns()) {
          pose.halt();
        }
      },
      onGrab: (at, by) => {
        hand = by;
        if (!model.owns()) {
          pose.grab(at, by);
        }
      },
      onDrag: (step) => {
        if (!model.owns()) {
          pose.drag(step);
        } else if (hand === "second") {
          model.rotateDrag(step.dx, step.dy, step.shift);
        } else {
          model.pan(step.dx, step.dy);
        }
      },
      onRelease: (stillMs) => {
        if (model.owns()) {
          model.endDrag();
        } else {
          pose.letGo(stillMs);
        }
      },
      onPairStart: (at) => {
        if (!model.owns()) {
          pose.beginPair(at);
        }
      },
      onPair: ({ x, y, dx, dy, zoom: units, twist, intent }) => {
        if (model.owns()) {
          model.zoomAt({ x, y }, Math.exp(units));
          model.twist(twist);
          model.pan(dx, dy);
        } else if (intent === "tilt") {
          pose.orbitPair(0, -dy * ORBIT_TILT_PER_PX);
        } else if (intent === "zoom") {
          pose.pinch(units, { x, y });
          pose.orbitPair(-twist, 0);
        }
      },
      onPairEnd: () => {
        if (model.owns()) {
          model.endDrag();
        }
      },
      onMouseLook: (dx, dy) => {
        if (!model.owns()) {
          pose.look(dx, dy);
        }
      },
      onWheelDolly: (units, x, y) => zoom(units, { x, y }),
      onWheelZoom: (ratio) => {
        if (!model.owns()) {
          pose.zoomBy(ratio);
        }
      },
    },
    keys: {
      back: () => {
        if (!model.owns()) {
          pose.back();
        }
      },
      north: () => {
        if (model.owns()) {
          model.turnTo(0);
        } else {
          pose.north();
        }
      },
      press: (code) => {
        if (model.owns()) {
          model.press(code);
        } else if (ZOOM_IN_KEYS.has(code)) {
          pose.dolly(KEY_ZOOM_UNITS);
        } else if (ZOOM_OUT_KEYS.has(code)) {
          pose.dolly(-KEY_ZOOM_UNITS);
        } else {
          pose.press(code);
        }
      },
      release: (code) => {
        pose.release(code);
        model.release(code);
      },
      releaseAll: () => {
        pose.releaseAll();
        model.releaseAll();
      },
      toggleMode: () => (model.owns() ? model.leave("fly") : pose.toggleMode()),
      toggleModel: () => (model.owns() ? model.leave() : model.enter()),
    },
    zoomStep: (way) => zoom(way * BUTTON_ZOOM_UNITS),
  };
}
