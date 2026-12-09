/** A value, or a range, dragged along a track. */
import {
  Slider as SliderRoot,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { cn } from "cn";
import type { ComponentProps } from "react";

/** One thumb per value; each takes its name from `thumbLabels`, a single
 *  one from the slider's own `aria-label` or `aria-labelledby`. */
function Slider({
  className,
  defaultValue,
  value,
  thumbLabels,
  "aria-label": label,
  "aria-labelledby": labelledBy,
  ...props
}: ComponentProps<typeof SliderRoot> & { thumbLabels?: string[] }) {
  const values = value ?? defaultValue;
  const thumbs = Array.isArray(values) ? values.length : 1;
  const thumbIndexes = Array.from({ length: thumbs }, (_, index) => index);

  return (
    <SliderRoot
      aria-label={thumbs > 1 ? label : undefined}
      aria-labelledby={thumbs > 1 ? labelledBy : undefined}
      className={cn(
        "data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full",
        className
      )}
      defaultValue={defaultValue}
      thumbAlignment="edge"
      value={value}
      {...props}
    >
      <SliderControl className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col">
        <SliderTrack className="relative grow rounded-md bg-muted select-none data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1">
          <SliderIndicator className="rounded-md bg-primary select-none" />
          {thumbIndexes.map((index) => (
            <SliderThumb
              aria-label={
                thumbLabels?.[index] ?? (thumbs > 1 ? undefined : label)
              }
              aria-labelledby={thumbs > 1 ? undefined : labelledBy}
              className="block size-3 shrink-0 rounded-md border border-ring bg-white ring-ring/30 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-2 has-focus-visible:ring-2 data-dragging:ring-2"
              index={index}
              key={index}
            />
          ))}
        </SliderTrack>
      </SliderControl>
    </SliderRoot>
  );
}

export { Slider };
