/**
 * The one glass everything that floats over the city is cut from: the
 * rail, the stick and the slider, the scale bar, the hints and the lines
 * that report. It is the panel's paper seen through, light or dark as the
 * device is, and dark over a night (`data-dusk`, city-walk.tsx), where a
 * light pane would glare. Under a finger, on the small screens, it is
 * thinner still: there it covers the most. Not the dark one on a dark
 * device: a day behind it would grey it until its light signs drown.
 * (Pieces of paper, the panel and the cards, are `bg-background`.)
 */
import type { MouseEvent } from "react";

/** The glass itself. */
export const HUD_GLASS =
  "border border-hud-foreground/8 bg-hud/70 text-hud-foreground shadow-sm backdrop-blur-lg backdrop-saturate-150 pointer-coarse:bg-hud/50 dark:pointer-coarse:bg-hud/70 in-data-dusk:theme-dark";

/** A button on that glass (the rail's, the designs' bar's), pressed or not;
 *  its size and its words are its own. */
export const HUD_PRESS =
  "flex touch-manipulation select-none items-center justify-center rounded-xl text-hud-foreground/75 outline-none transition-colors hover:bg-hud-foreground/8 hover:text-hud-foreground focus-visible:ring-2 focus-visible:ring-hud-foreground/60 data-pressed:bg-hud-foreground/12 data-pressed:text-hud-foreground";

/** A click leaves the focus where it was: the keys stay the scene's. */
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/** The place at the top of the scene, in the middle, that its pills take
 *  turns in: what streams (stream-pill.tsx), a style on its way
 *  (style-coming.tsx). Below the designs' bar (design-bar.tsx) while it
 *  stands before them there. */
export const HUD_TOP =
  "pointer-events-none absolute top-4 left-1/2 z-20 -translate-x-1/2 landscape-short:top-16 [[data-designs]~&]:top-29 [[data-designs]~*_&]:top-29";
