/** A text field of several lines that grows with what it holds. */
import { Textarea as TextareaPart } from "@ui-sdk/react/textarea";
import { cn } from "cn";
import type { ComponentProps } from "react";

function Textarea({
  className,
  ...props
}: ComponentProps<typeof TextareaPart>) {
  return (
    <TextareaPart
      className={cn(
        "flex field-sizing-content min-h-16 w-full resize-none rounded-md border border-input bg-input/20 px-2 py-2 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 md:text-xs/relaxed dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  );
}

export { Textarea };
