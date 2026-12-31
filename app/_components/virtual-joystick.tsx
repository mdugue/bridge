"use client";
/**
 * What a thumb moves by on a touch screen, one place for both (ADR 0071):
 * on foot the stick that walks, in the air the slider that climbs and
 * sinks. Each holds a thumb that follows the finger from the middle and
 * springs back when it lets go; pointer capture keeps the gesture when the
 * finger leaves the base.
 */
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { cn } from "cn";
import { clamp } from "@/lib/city/math";
import { HUD_GLASS } from "./hud-glass";

/** What the finger moves: a pale stone on the glass. */
const THUMB =
  "absolute inset-0 m-auto rounded-full bg-white/85 shadow-[0_1px_3px_rgb(0_0_0/0.2)] dark:bg-white/55 in-data-dusk:bg-white/55";

/** Base diameter in px; the thumb travels within base/2 - thumb/2. */
const BASE_PX = 104;
const THUMB_PX = 44;
const TRAVEL_PX = (BASE_PX - THUMB_PX) / 2;
/** Pushed this far past the travel, the walk is a run. */
const RUN_AT = 1.45;

/** The slider's track, its thumb and how far that goes, px. */
const TRACK_PX = 140;
const KNOB_PX = 34;
const SLIDE_PX = (TRACK_PX - KNOB_PX) / 2 - 3;

/** Where the finger is, px from the base's middle; null: let go. */
type Finger = { dx: number; dy: number } | null;

/** The base's handlers: every move of the finger that came down on it. */
function useFinger(onFinger: (at: Finger) => void) {
  const base = useRef<HTMLDivElement>(null);
  const held = useRef<number | null>(null);
  // Gone mid-push (a pinch took off, a sheet opened): the release never
  // comes, and the camera would go on.
  const latest = useRef(onFinger);
  useEffect(() => {
    latest.current = onFinger;
  });
  useEffect(() => () => latest.current(null), []);

  const follow = (e: PointerEvent) => {
    const rect = base.current?.getBoundingClientRect();
    if (rect && held.current === e.pointerId) {
      onFinger({
        dx: e.clientX - (rect.left + rect.width / 2),
        dy: e.clientY - (rect.top + rect.height / 2),
      });
    }
  };
  const release = () => {
    held.current = null;
    onFinger(null);
  };
  return {
    base,
    onPointerCancel: release,
    onPointerDown: (e: PointerEvent) => {
      held.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      follow(e);
    },
    onPointerMove: follow,
    onPointerUp: release,
  };
}

interface Push {
  /** the thumb's place, px from the middle */
  x: number;
  y: number;
  run: boolean;
}
const REST: Push = { x: 0, y: 0, run: false };

/** Where a finger puts the stick's thumb. */
function pushOf(at: Finger): Push {
  if (!at) {
    return REST;
  }
  const reach = Math.hypot(at.dx, at.dy) / TRAVEL_PX;
  const k = Math.max(reach, 1);
  return { x: at.dx / k, y: at.dy / k, run: reach > RUN_AT };
}

/**
 * The walk's stick: drag the thumb to walk, on past the rim to run,
 * release to stop.
 */
export const VirtualJoystick = ({
  onChange,
}: {
  /** x = strafe right, y = forward, both in [-1, 1]; `run` past the rim */
  onChange: (x: number, y: number, run: boolean) => void;
}) => {
  const [push, setPush] = useState(REST);
  const { base, ...finger } = useFinger((at) => {
    const next = pushOf(at);
    setPush(next);
    // screen up = forward
    onChange(next.x / TRAVEL_PX, -next.y / TRAVEL_PX, next.run);
  });

  return (
    <div
      aria-hidden
      className={cn(
        "relative touch-none select-none rounded-full transition-shadow",
        HUD_GLASS,
        push.run && "ring-2 ring-hud-foreground/50"
      )}
      data-testid="joystick"
      ref={base}
      style={{ width: BASE_PX, height: BASE_PX }}
      {...finger}
    >
      <div
        className={cn(THUMB, "size-11 [translate:var(--x)_var(--y)]")}
        style={{ "--x": `${push.x}px`, "--y": `${push.y}px` } as CSSProperties}
      />
    </div>
  );
};

/**
 * The flight's height slider: the thumb up climbs, down sinks, release
 * hovers. The further it is pushed the faster, a small push very slowly.
 */
export const HeightSlider = ({
  onChange,
}: {
  /** the climb asked for, in [-1, 1]: + up */
  onChange: (climb: number) => void;
}) => {
  const [y, setY] = useState(0);
  const { base, ...finger } = useFinger((at) => {
    const next = at ? clamp(at.dy, -SLIDE_PX, SLIDE_PX) : 0;
    const up = -next / SLIDE_PX;
    setY(next);
    onChange(up * Math.abs(up));
  });

  return (
    <div
      aria-hidden
      className={cn(
        "relative flex w-11 touch-none select-none flex-col items-center justify-between rounded-full py-2.5",
        HUD_GLASS
      )}
      data-testid="height-slider"
      ref={base}
      style={{ height: TRACK_PX }}
      {...finger}
    >
      <ChevronUpIcon className="size-5 opacity-70" strokeWidth={1.75} />
      <ChevronDownIcon className="size-5 opacity-70" strokeWidth={1.75} />
      <div
        className={cn(THUMB, "size-8.5 [translate:0_var(--y)]")}
        style={{ "--y": `${y}px` } as CSSProperties}
      />
    </div>
  );
};
