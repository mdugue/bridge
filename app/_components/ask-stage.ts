/**
 * Where Frag die Stadt stands on a desktop (ADR 0067): centred in the
 * city's free width, between the selection's cards (when they show) and
 * the rail or the open sidebar beside it, at the bottom (the talking
 * stage, ask-city.tsx).
 */
import { cn } from "cn";

/** The rail's room at the right, and the open panel's with it
 *  (`--right-room`, sidebar.tsx), and a gap. In a short window the rail's
 *  lower end is a row of up to eight buttons (hud-rail.tsx); the question
 *  keeps its 24rem all the same. */
export const askRight = (aside: boolean): string =>
  aside
    ? "[--ask-right:var(--right-room)]"
    : "[--ask-right:calc(var(--hud-rail)+1rem)] landscape-short:[--ask-right:min(28.5rem,calc(100%-25rem))]";

/** Whether something stands in the way at the bottom left: the
 *  selection's cards, or Modell's scale bar while the open sidebar leaves
 *  no room beside it. */
export function leftTaken(
  aside: boolean,
  cards: boolean,
  mode: string | undefined
): boolean {
  return cards || (aside && mode === "model");
}

export function stageClass(aside: boolean, cards: boolean): string {
  // never narrower than 24rem: on a small screen it covers the column
  // (or Modell's scale bar) rather than shrink
  return cn(
    "pointer-events-none absolute bottom-6 z-30 mx-auto flex max-w-[40rem] flex-col items-stretch gap-3",
    "right-(--ask-right) left-(--ask-left) max-h-[calc(100%-5rem)]",
    askRight(aside),
    // the cards' column (city-walk.tsx) and a gap
    cards
      ? "[--ask-left:max(1rem,min(calc(var(--stack-w)+2rem),calc(100%-var(--ask-right)-24rem)))]"
      : "[--ask-left:max(1rem,min(6rem,calc(100%-var(--ask-right)-24rem)))]"
  );
}
