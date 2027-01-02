"use client";

import { cn } from "cn";
import { RENDER_STYLE_BY_ID } from "@/lib/city/render-style";
import type { RenderStyle } from "@/lib/city/render-style";
import { HUD_GLASS } from "./hud-glass";
import { useSceneStatus } from "./scene-status";
import type { StyleComing } from "./style-switch";
import { useLate } from "./use-late";

/**
 * A picture style on its way: the scene builds it beside the frames that
 * still show the last one (style-switch.ts), and the HUD uncovers its
 * swatch from the left as far as it is built, behind the line in the
 * scene's progress ink the city fills in behind at the start. In the panel
 * it is the card that was pressed; at the top of the scene a pill says so
 * to whoever switched with *V*, or closed the panel meanwhile. It goes in
 * the frame the style shows: the picture is the news then.
 */

/** A style built before is there in a few frames: nothing to say. */
const DELAY_MS = 250;

/** The style being built, once that has taken long enough to be told. */
export function useStyleComing(): StyleComing | null {
  const coming = useSceneStatus("styleComing");
  return useLate(coming !== null, DELAY_MS) ? coming : null;
}

/** A style's two swatches; with a `share`, uncovered that far. */
export const StyleSwatch = ({
  className,
  share,
  style,
}: {
  className: string;
  share?: number;
  style: RenderStyle;
}) => {
  const [paper, ink] = RENDER_STYLE_BY_ID[style].swatch;
  return (
    <span
      aria-hidden
      className={cn("relative overflow-clip", className)}
      style={{
        background: `linear-gradient(135deg, ${paper} 0 55%, ${ink} 55% 100%)`,
      }}
    >
      {share !== undefined && (
        <span
          className="absolute inset-0 border-[var(--load-ink)] border-l-2 bg-background/80 transition-transform duration-500 ease-out"
          style={{ transform: `translateX(${Math.round(share * 100)}%)` }}
        />
      )}
      <span className="absolute inset-0 rounded-[inherit] ring-1 ring-black/10 ring-inset" />
    </span>
  );
};

/** The pill. (Its `<output>` stays, so that what lands in it is read out.) */
export const StylePill = ({ coming }: { coming: StyleComing | null }) => (
  <output
    aria-live="polite"
    className="pointer-events-none absolute top-4 left-1/2 z-20 landscape-short:top-16 -translate-x-1/2"
  >
    {coming && (
      <span
        className={cn(
          "flex h-9 items-center gap-2.5 whitespace-nowrap rounded-full pr-3.5 pl-2.5 font-medium text-xs leading-none transition-opacity duration-200 starting:opacity-0",
          HUD_GLASS
        )}
      >
        <StyleSwatch
          className="h-4 w-9 rounded-full"
          share={coming.share}
          style={coming.style}
        />
        {RENDER_STYLE_BY_ID[coming.style].label} wird gezeichnet
      </span>
    )}
  </output>
);
