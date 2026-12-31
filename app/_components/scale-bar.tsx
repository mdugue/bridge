"use client";

import { cn } from "cn";
import { scaleBarFor, scaleLabel } from "@/lib/city/model-view";
import { HUD_GLASS } from "./hud-glass";

/** CSS px the scale bar may take at most. */
const BAR_MAX_PX = 150;

/**
 * The scale bar: a round length in alternating black and white segments,
 * labelled at 0, half and the end — HUD legend on the HUD's glass, never in
 * the scene (ADR 0042). It measures every length parallel to the picture
 * plane: the picture's horizontal in every view, and the whole plane in a
 * Lageplan, a Militärperspektive (the ground) and an Ansicht.
 */
export const ScaleBar = ({
  metresPerPixel,
  scale,
}: {
  metresPerPixel: number;
  scale: number;
}) => {
  const bar = scaleBarFor(metresPerPixel, BAR_MAX_PX);
  const w = bar.px;
  const quarter = w / 4;
  return (
    <figure
      aria-label={`Maßstabsleiste: ${bar.labels[2]}, ${scaleLabel(scale)}`}
      className={cn(
        "m-0 flex flex-col gap-1 rounded-2xl px-3 pt-1.5 pb-2",
        HUD_GLASS
      )}
      data-testid="scale-bar"
    >
      <svg
        aria-hidden
        className="overflow-visible"
        height={22}
        viewBox={`0 0 ${w} 22`}
        width={w}
      >
        <g fontSize={10} fill="currentColor">
          <text x={0} y={9}>
            {bar.labels[0]}
          </text>
          <text textAnchor="middle" x={w / 2} y={9}>
            {bar.labels[1]}
          </text>
          <text textAnchor="end" x={w} y={9}>
            {bar.labels[2]}
          </text>
        </g>
        <g stroke="currentColor" strokeWidth={1}>
          <rect fill="white" height={6} width={quarter} x={0.5} y={14.5} />
          <rect
            fill="black"
            height={6}
            width={quarter}
            x={quarter + 0.5}
            y={14.5}
          />
          <rect
            fill="white"
            height={6}
            width={w / 2 - 1}
            x={w / 2 + 0.5}
            y={14.5}
          />
        </g>
      </svg>
      <figcaption className="font-mono text-[10px] text-hud-foreground/75 leading-none tabular-nums">
        {scaleLabel(scale)}
        <span className="text-hud-foreground/60"> · bei 96 dpi</span>
      </figcaption>
    </figure>
  );
};
