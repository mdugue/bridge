/** A panel beside its trigger: UI SDK's popover on the HUD's surface. */
import {
  PopoverContent as PopoverContentPart,
  PopoverDescription as PopoverDescriptionPart,
  PopoverTitle as PopoverTitlePart,
} from "@ui-sdk/react/popover";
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

function PopoverHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("flex flex-col gap-1 text-xs", className)} {...props} />
  );
}

function PopoverTitle({
  className,
  ...props
}: ComponentProps<typeof PopoverTitlePart>) {
  return (
    <PopoverTitlePart
      className={cn("text-sm font-medium", className)}
      {...props}
    />
  );
}

function PopoverDescription({
  className,
  ...props
}: ComponentProps<typeof PopoverDescriptionPart>) {
  return (
    <PopoverDescriptionPart
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  );
}

export { Popover, PopoverTrigger } from "@ui-sdk/react/popover";
export { PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle };
