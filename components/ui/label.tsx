"use client";

/** A label that names any control by its `htmlFor`, a slider included. */
import { Label as LabelPart } from "@ui-sdk/react/label";
import { cn } from "cn";
import type { ComponentProps } from "react";

function Label({
  className,
  ...props
}: ComponentProps<typeof LabelPart> & { className?: string }) {
  return (
    <LabelPart
      className={cn(
        "flex select-none items-center gap-2 font-medium text-xs/relaxed leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export { Label };
