/**
 * Where Frag die Stadt stands on a desktop (ADR 0067): centred in the
 * city's free width, between the selection's cards (when they show) and
 * the toolbar or the open sidebar, at the bottom. The idle line
 * (ask-launcher.tsx) and the talking stage (ask-city.tsx) share it, so
 * opening one puts the other in its place.
 */
import { cn } from "cn";

/** Whether something stands at the bottom left: the selection's cards,
 *  or Modell's instruments, which move there while the sidebar is open
 *  (city-walk.tsx's SceneOverlays). */
export function leftTaken(
  aside: boolean,
  cards: boolean,
  mode: string | undefined
): boolean {
  return cards || (aside && mode === "model");
}

export function stageClass(aside: boolean, cards: boolean): string {
  // never narrower than 24rem: on a small screen it covers the column
  // (or Modell's instruments) rather than shrink
  return cn(
    "pointer-events-none absolute bottom-6 z-30 mx-auto flex max-w-[40rem] flex-col items-stretch gap-3 [--stack-w:min(22rem,100%-2rem)] lg:[--stack-w:min(28rem,100%-2rem)] 2xl:[--stack-w:32rem]",
    "right-(--ask-right) left-(--ask-left) max-h-[calc(100%-5rem)]",
    // the open sidebar's width (city-walk.tsx) and a gap, else the toolbar's
    aside ? "[--ask-right:22.75rem]" : "[--ask-right:6rem]",
    // the cards' column (city-walk.tsx, the same widths) and a gap
    cards
      ? "[--ask-left:max(1rem,min(calc(var(--stack-w)+2rem),calc(100%-var(--ask-right)-24rem)))]"
      : "[--ask-left:max(1rem,min(6rem,calc(100%-var(--ask-right)-24rem)))]"
  );
}
