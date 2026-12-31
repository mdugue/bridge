"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { cn } from "cn";
import { HUD_GLASS } from "./hud-glass";

/** Base diameter in px; the thumb travels within base/2 - thumb/2. */
const BASE_PX = 112;
const THUMB_PX = 48;
const TRAVEL_PX = (BASE_PX - THUMB_PX) / 2;
/** Pushed this far past the travel, the walk is a run. */
const RUN_AT = 1.45;

interface Push {
  /** the thumb's place, px from the middle */
  x: number;
  y: number;
  run: boolean;
}
const REST: Push = { x: 0, y: 0, run: false };

/** Where a finger `dx`, `dy` px from the middle puts the thumb. */
function pushOf(dx: number, dy: number): Push {
  const reach = Math.hypot(dx, dy) / TRAVEL_PX;
  const k = Math.max(reach, 1);
  return { x: dx / k, y: dy / k, run: reach > RUN_AT };
}

/**
 * The walk's stick on a touch screen: drag the thumb to walk, on past the
 * rim to run, release to stop. Pointer capture keeps the gesture when the
 * finger leaves the base.
 */
export const VirtualJoystick = ({
  onChange,
}: {
  /** x = strafe right, y = forward, both in [-1, 1]; `run` past the rim */
  onChange: (x: number, y: number, run: boolean) => void;
}) => {
  const base = useRef<HTMLDivElement>(null);
  const finger = useRef<number | null>(null);
  const [push, setPush] = useState(REST);
  // Gone mid-push (a pinch took off, a sheet opened): the release never
  // comes, and the walk would go on.
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => () => latest.current(0, 0, false), []);

  const show = (next: Push) => {
    setPush(next);
    // screen up = forward
    onChange(next.x / TRAVEL_PX, -next.y / TRAVEL_PX, next.run);
  };
  const follow = (e: PointerEvent) => {
    const rect = base.current?.getBoundingClientRect();
    if (rect && finger.current === e.pointerId) {
      show(
        pushOf(
          e.clientX - (rect.left + rect.width / 2),
          e.clientY - (rect.top + rect.height / 2)
        )
      );
    }
  };
  const release = () => {
    finger.current = null;
    show(REST);
  };

  return (
    <div
      aria-hidden
      className={cn(
        "relative touch-none select-none rounded-full transition-shadow",
        HUD_GLASS,
        push.run && "ring-2 ring-white/70"
      )}
      data-testid="joystick"
      onPointerCancel={release}
      onPointerDown={(e) => {
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        follow(e);
      }}
      onPointerMove={follow}
      onPointerUp={release}
      ref={base}
      style={{ width: BASE_PX, height: BASE_PX }}
    >
      <div
        className="absolute inset-0 m-auto size-12 rounded-full bg-white/85 shadow-md [translate:var(--x)_var(--y)]"
        style={{ "--x": `${push.x}px`, "--y": `${push.y}px` } as CSSProperties}
      />
    </div>
  );
};
