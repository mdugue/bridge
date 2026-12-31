"use client";

/**
 * The rail at the scene's right edge (ADR 0071): every button that works
 * on the view, in one shape, in groups that keep their places: an icon
 * over its word, and under a finger the icon alone, the word left to a
 * screen reader. scene-rail.tsx says which buttons there are.
 */
import { Button } from "@ui-sdk/react/button";
import { Toggle } from "@ui-sdk/react/toggle";
import { LoaderCircleIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "cn";
import type { MouseEvent, ReactNode } from "react";
import { HUD_GLASS } from "./hud-glass";

export interface RailButtonProps {
  /** a spinner instead of the icon while it works */
  busy?: boolean;
  /** what the icon's place shows instead of an icon (the compass) */
  children?: ReactNode;
  icon?: LucideIcon;
  /** the word under the icon */
  label: string;
  /** what a screen reader says, where the word alone is too little */
  name?: string;
  onPress: () => void;
  /** a toggle's state; left out for a plain action */
  pressed?: boolean;
  testId?: string;
  /** the longer explanation on hover */
  title: string;
}

const LOOK =
  "flex h-11 w-13 shrink-0 touch-manipulation select-none flex-col items-center justify-center gap-1 rounded-xl text-[10px] text-hud-foreground/75 leading-none outline-none transition-colors hover:bg-hud-foreground/8 hover:text-hud-foreground focus-visible:ring-2 focus-visible:ring-hud-foreground/60 data-pressed:bg-hud-foreground/12 data-pressed:text-hud-foreground pointer-coarse:w-11 pointer-coarse:rounded-full pointer-coarse:bg-clip-content pointer-coarse:p-1 [&_svg]:shrink-0";

/** A click leaves the focus where it was: the keys stay the scene's. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

export const RailButton = ({
  busy,
  children,
  icon: Icon,
  label,
  name,
  onPress,
  pressed,
  testId,
  title,
}: RailButtonProps) => {
  const Shown = busy ? LoaderCircleIcon : Icon;
  const common = {
    "aria-busy": busy,
    "aria-label": name,
    className: LOOK,
    "data-testid": testId,
    onMouseDown: keepFocus,
    title,
  };
  const face = (
    <>
      {children}
      {Shown && (
        <Shown
          aria-hidden
          className={cn(
            "size-4.5 pointer-coarse:size-5",
            busy && "animate-spin"
          )}
          strokeWidth={1.75}
        />
      )}
      <span className="pointer-coarse:sr-only">{label}</span>
    </>
  );
  return pressed === undefined ? (
    <Button {...common} onClick={onPress}>
      {face}
    </Button>
  ) : (
    <Toggle {...common} onPressedChange={onPress} pressed={pressed}>
      {face}
    </Toggle>
  );
};

/** Buttons that belong together, on one piece of the glass; `className`:
 *  how it lies in a short window, where it is not a row. */
export const RailGroup = ({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  label: string;
}) => (
  <fieldset
    aria-label={label}
    className={cn(
      "m-0 flex min-w-0 flex-col rounded-2xl p-1 pointer-coarse:rounded-full pointer-coarse:p-0 landscape-short:flex-row",
      HUD_GLASS,
      className
    )}
  >
    {children}
  </fieldset>
);

/**
 * One end of the rail: `top` hangs from the corner, `bottom` stands on the
 * scene's foot, so neither moves when a button comes or goes in the other.
 * A phone held sideways has no height for two columns: there each end is a
 * row that keeps its corner, until the panel opens beside it: then the top
 * is a column again and the bottom makes room (scene-rail.tsx). An agent
 * does not see it: the Stadtansicht (city-view.tsx) carries the view for it.
 */
export const Rail = ({
  children,
  className,
  end,
}: {
  children: ReactNode;
  className?: string;
  end: "bottom" | "top";
}) => (
  <div
    className={cn(
      "absolute right-3 flex flex-col items-end gap-2 md:right-4 landscape-short:flex-row",
      end === "top" ? "top-3 z-40 md:top-4" : "z-20",
      className
    )}
    data-agent-hidden=""
  >
    {children}
  </div>
);
