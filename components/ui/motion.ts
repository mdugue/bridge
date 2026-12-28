/**
 * The one entrance and exit every popup of the HUD shares: a short fade
 * and a slight growth out of its trigger. UI SDK marks the first frame
 * with `data-starting-style` and holds the element through its exit with
 * `data-ending-style`, so a transition is all it takes.
 */
export const popupMotion =
  "origin-(--transform-origin) transition-[opacity,scale] duration-100 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none";

/** The backdrop's fade behind a dialog. */
export const backdropMotion =
  "transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0";
