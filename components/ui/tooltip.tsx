/** A short hint at its trigger: UI SDK's tooltip on the HUD's surface. */
import { TooltipContent as TooltipContentPart } from "@ui-sdk/react/tooltip";
import { cn } from "cn";
import type { ComponentProps } from "react";
import { popupMotion } from "./motion";

function TooltipContent({
  className,
  sideOffset = 6,
  ...props
}: ComponentProps<typeof TooltipContentPart>) {
  return (
    <TooltipContentPart
      className={cn(
        "w-max max-w-64 rounded-md bg-popover px-2.5 py-1.5 text-left text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10 text-shadow-none",
        popupMotion,
        className
      )}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

export { Tooltip, TooltipTrigger } from "@ui-sdk/react/tooltip";
export { TooltipContent };
