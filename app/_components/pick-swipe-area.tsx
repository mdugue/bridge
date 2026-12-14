"use client";

/**
 * The touch screen's way through a selection of several picks: a swipe
 * across the Detailansicht's sheet leafs to the next or the one before.
 * Apart from the stack of cards (pick-stack.tsx), which is a chunk of its
 * own: this one is in the sheet from its first render.
 */
import { useRef } from "react";
import type { ReactNode } from "react";
import { swipeStep } from "@/lib/city/pick-swipe";

/**
 * A swipe across `children` leafs through the picks (−1 back, +1 on) —
 * the touch screen's sheet, which is drawn apart from the stack, in a
 * portal: React's pointer events still bubble here through it, the
 * browser's do not. It adds no box of its own (`display: contents`) and
 * stays in place whether it listens or not, so the sheet is never
 * mounted anew.
 */
export const PickSwipe = ({
  children,
  enabled,
  onStep,
}: {
  children: ReactNode;
  enabled: boolean;
  onStep: (step: -1 | 1) => void;
}) => {
  const start = useRef<{ t: number; x: number; y: number } | null>(null);
  return (
    <div
      className="contents"
      onPointerCancel={() => {
        start.current = null;
      }}
      onPointerDown={(event) => {
        start.current =
          enabled && event.isPrimary
            ? { t: event.timeStamp, x: event.clientX, y: event.clientY }
            : null;
      }}
      onPointerUp={(event) => {
        const from = start.current;
        start.current = null;
        if (!from) {
          return;
        }
        const dx = event.clientX - from.x;
        const dy = event.clientY - from.y;
        const seconds = Math.max((event.timeStamp - from.t) / 1000, 0.016);
        // a mostly sideways swipe; a scroll or pull of the sheet is not one
        if (Math.abs(dx) > Math.abs(dy) * 1.5) {
          const by = swipeStep(dx, dx / seconds);
          if (by !== 0) {
            onStep(by);
          }
        }
      }}
    >
      {children}
    </div>
  );
};
