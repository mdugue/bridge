"use client";

/** Toggles sharing one tab stop, one look and, when single, one choice. */
import {
  Toggle as TogglePart,
  ToggleGroup as ToggleGroupPart,
} from "@ui-sdk/react/toggle";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { createContext, useContext, useMemo } from "react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";

import { toggleVariants } from "@/components/ui/toggle";

type Look = VariantProps<typeof toggleVariants>;

const ToggleGroupContext = createContext<Look>({});

/** A row of toggles, `spacing` (in the theme's spacing steps) apart. */
function ToggleGroup({
  className,
  variant,
  size,
  spacing = 2,
  children,
  ...props
}: Omit<ComponentProps<typeof ToggleGroupPart>, "children"> &
  Look & { children?: ReactNode; spacing?: number }) {
  const look = useMemo(() => ({ variant, size }), [variant, size]);
  return (
    <ToggleGroupPart
      className={cn(
        "flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-md",
        className
      )}
      style={{ "--gap": spacing } as CSSProperties}
      {...props}
    >
      <ToggleGroupContext.Provider value={look}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPart>
  );
}

/** One toggle of a group, in the group's look. */
function ToggleGroupItem({
  className,
  ...props
}: ComponentProps<typeof TogglePart>) {
  const look = useContext(ToggleGroupContext);
  return (
    <TogglePart
      className={cn(
        "shrink-0 focus:z-10 focus-visible:z-10",
        toggleVariants(look),
        className
      )}
      data-group-item=""
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
