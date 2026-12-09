/**
 * A sheet from an edge of the screen: UI SDK's drawer, which follows the
 * finger, rests on snap points and may leave the page live behind it.
 * The drawer places and moves the content; this file gives it a surface.
 */
import {
  DrawerBackdrop,
  DrawerContent as DrawerContentPart,
  DrawerDescription as DrawerDescriptionPart,
  DrawerHandle as DrawerHandlePart,
  DrawerTitle as DrawerTitlePart,
} from "@ui-sdk/react/drawer";
import { cn } from "cn";
import type { ComponentProps } from "react";

/** `backdrop={false}` for a sheet the page stays live behind. */
function DrawerContent({
  className,
  backdrop = true,
  ...props
}: ComponentProps<typeof DrawerContentPart> & { backdrop?: boolean }) {
  return (
    <>
      {backdrop && (
        <DrawerBackdrop className="fixed inset-0 bg-black/80 data-hidden:hidden" />
      )}
      <DrawerContentPart
        className={cn(
          "relative flex flex-col bg-popover text-xs/relaxed text-popover-foreground shadow-lg outline-none data-dragging:select-none",
          // what shows past the edge when a drag overshoots
          "after:pointer-events-none after:absolute after:bg-inherit",
          "data-[side=bottom]:max-h-[calc(100dvh-3rem)] data-[side=bottom]:w-full data-[side=bottom]:rounded-t-xl data-[side=bottom]:after:inset-x-0 data-[side=bottom]:after:top-full data-[side=bottom]:after:h-24",
          "data-[side=top]:max-h-[calc(100dvh-3rem)] data-[side=top]:w-full data-[side=top]:rounded-b-xl data-[side=top]:after:inset-x-0 data-[side=top]:after:bottom-full data-[side=top]:after:h-24",
          "data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:after:inset-y-0 data-[side=left]:after:right-full data-[side=left]:after:w-24 data-[side=left]:sm:max-w-sm",
          "data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=right]:after:inset-y-0 data-[side=right]:after:left-full data-[side=right]:after:w-24 data-[side=right]:sm:max-w-sm",
          className
        )}
        {...props}
      />
    </>
  );
}

/** The grip: a press steps to the next snap point, the arrow keys choose one. */
function DrawerHandle({
  className,
  ...props
}: ComponentProps<typeof DrawerHandlePart>) {
  return (
    <DrawerHandlePart
      className={cn(
        "flex h-5 w-full shrink-0 cursor-grab touch-none items-center justify-center outline-none after:block after:h-1 after:w-12 after:rounded-full after:bg-muted focus-visible:after:bg-ring active:cursor-grabbing",
        className
      )}
      {...props}
    />
  );
}

function DrawerTitle({
  className,
  ...props
}: ComponentProps<typeof DrawerTitlePart>) {
  return (
    <DrawerTitlePart
      className={cn(
        "font-heading text-sm font-medium text-foreground",
        className
      )}
      {...props}
    />
  );
}

function DrawerDescription({
  className,
  ...props
}: ComponentProps<typeof DrawerDescriptionPart>) {
  return (
    <DrawerDescriptionPart
      className={cn(
        "text-xs/relaxed text-balance text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

export { Drawer, DrawerClose } from "@ui-sdk/react/drawer";
export { DrawerContent, DrawerDescription, DrawerHandle, DrawerTitle };
