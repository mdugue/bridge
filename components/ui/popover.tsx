/** A panel beside its trigger: UI SDK's popover on the HUD's surface. */
import { PopoverContent as PopoverContentPart } from "@ui-sdk/react/popover";
import { cn } from "cn";
import type { ComponentProps } from "react";
import { popupMotion } from "./motion";

function PopoverContent({
  className,
  sideOffset = 4,
  ...props
}: ComponentProps<typeof PopoverContentPart>) {
  return (
    <PopoverContentPart
      className={cn(
        "flex w-72 flex-col gap-4 rounded-lg bg-popover p-2.5 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden",
        popupMotion,
        className
      )}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

export { Popover, PopoverTrigger } from "@ui-sdk/react/popover";
export { PopoverContent };
