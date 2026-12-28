/** One value dragged along a track. */
import {
  Slider as SliderRoot,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { cn } from "cn";

/** The thumb takes its name from the slider's own `aria-label` or
 *  `aria-labelledby`. */
function Slider({
  className,
  "aria-label": label,
  "aria-labelledby": labelledBy,
  ...props
}: Parameters<typeof SliderRoot<number>>[0]) {
  return (
    <SliderRoot<number>
      className={cn(
        "data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full",
        className
      )}
      thumbAlignment="edge"
      {...props}
    >
      <SliderControl className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col">
        <SliderTrack className="relative grow rounded-md bg-muted select-none data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1">
          <SliderIndicator className="rounded-md bg-primary select-none" />
          <SliderThumb
            aria-label={label}
            aria-labelledby={labelledBy}
            className="block size-3 shrink-0 rounded-md border border-ring bg-white ring-ring/30 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-2 has-focus-visible:ring-2 data-dragging:ring-2"
          />
        </SliderTrack>
      </SliderControl>
    </SliderRoot>
  );
}

export { Slider };
