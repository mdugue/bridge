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

/** Base diameter in px; the thumb travels within base/2 - thumb/2. */
const BASE_PX = 112;
const THUMB_PX = 48;
const TRAVEL_PX = (BASE_PX - THUMB_PX) / 2;
/** Pushed this far past the travel, the walk is a run. */
const RUN_AT = 1.45;

/** The slider's track, its thumb and how far that goes, px. */
const TRACK_PX = 164;
const KNOB_PX = 40;
const SLIDE_PX = (TRACK_PX - KNOB_PX) / 2 - 4;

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
        push.run && "ring-2 ring-white/70"
      )}
      data-testid="joystick"
      ref={base}
      style={{ width: BASE_PX, height: BASE_PX }}
      {...finger}
    >
      <div
        className="absolute inset-0 m-auto size-12 rounded-full bg-white/85 shadow-md [translate:var(--x)_var(--y)]"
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
        "relative flex w-12 touch-none select-none flex-col items-center justify-between rounded-3xl py-2 text-[10px] text-hud-foreground/85 leading-none",
        HUD_GLASS
      )}
      data-testid="height-slider"
      ref={base}
      style={{ height: TRACK_PX }}
      {...finger}
    >
      <span className="flex flex-col items-center gap-0.5">
        <ChevronUpIcon className="size-4" />
        Höher
      </span>
      <span className="flex flex-col items-center gap-0.5">
        Tiefer
        <ChevronDownIcon className="size-4" />
      </span>
      <div
        className="absolute inset-0 m-auto size-10 rounded-full bg-white shadow-md [translate:0_var(--y)]"
        style={{ "--y": `${y}px` } as CSSProperties}
      />
    </div>
  );
};
