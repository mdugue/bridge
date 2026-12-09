/** One choice from a list that opens at its trigger. */
import {
  SelectContent as SelectContentPart,
  SelectGroup as SelectGroupPart,
  SelectGroupLabel as SelectGroupLabelPart,
  SelectItem as SelectItemPart,
  SelectItemIndicator,
  SelectItemText,
  SelectTrigger as SelectTriggerPart,
  SelectValue as SelectValuePart,
} from "@ui-sdk/react/select";
import { cn } from "cn";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { popupMotion } from "./motion";

function SelectGroup({
  className,
  ...props
}: ComponentProps<typeof SelectGroupPart>) {
  return (
    <SelectGroupPart className={cn("scroll-my-1 p-1", className)} {...props} />
  );
}

function SelectValue({
  className,
  ...props
}: ComponentProps<typeof SelectValuePart>) {
  return (
    <SelectValuePart
      className={cn(
        "line-clamp-1 flex flex-1 items-center gap-1.5 text-left",
        className
      )}
      {...props}
    />
  );
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: Omit<ComponentProps<typeof SelectTriggerPart>, "children"> & {
  children?: ReactNode;
  size?: "sm" | "default";
}) {
  return (
    <SelectTriggerPart
      data-size={size}
      className={cn(
        "flex w-fit items-center justify-between gap-1.5 rounded-md border border-input bg-input/20 px-2 py-1.5 text-xs/relaxed whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 data-disabled:cursor-not-allowed data-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-7 data-[size=sm]:h-6 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className
      )}
      {...props}
    >
      {children}
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none size-3.5 text-muted-foreground"
      />
    </SelectTriggerPart>
  );
}

/** The list sits over its trigger with the chosen item on it, as a
 *  native select does; frosted like the HUD's other menus. */
function SelectContent({
  className,
  sideOffset = 4,
  alignItemWithTrigger = true,
  ...props
}: ComponentProps<typeof SelectContentPart>) {
  return (
    <SelectContentPart
      alignItemWithTrigger={alignItemWithTrigger}
      className={cn(
        "max-h-(--available-height) w-(--anchor-width) min-w-32 overflow-x-hidden overflow-y-auto overscroll-contain rounded-lg border-0 bg-popover/70 p-0 text-popover-foreground shadow-md ring-1 ring-foreground/10 backdrop-blur-2xl backdrop-saturate-150",
        !alignItemWithTrigger && popupMotion,
        className
      )}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function SelectGroupLabel({
  className,
  ...props
}: ComponentProps<typeof SelectGroupLabelPart>) {
  return (
    <SelectGroupLabelPart
      className={cn("px-2 py-1.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof SelectItemPart>, "children"> & {
  children?: ReactNode;
}) {
  return (
    <SelectItemPart
      className={cn(
        "relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 pr-7 text-xs/relaxed outline-hidden select-none data-highlighted:bg-foreground/10 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className
      )}
      {...props}
    >
      <SelectItemText className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">
        {children}
      </SelectItemText>
      <SelectItemIndicator className="pointer-events-none absolute right-2 flex items-center justify-center">
        <CheckIcon aria-hidden="true" />
      </SelectItemIndicator>
    </SelectItemPart>
  );
}

export { Select } from "@ui-sdk/react/select";
export {
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
};
