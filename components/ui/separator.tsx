/** A hairline between groups, horizontal or vertical. */
import { Separator as SeparatorPart } from "@ui-sdk/react/separator";
import { cn } from "cn";
import type { ComponentProps } from "react";

function Separator({
  className,
  ...props
}: ComponentProps<typeof SeparatorPart>) {
  return (
    <SeparatorPart
      className={cn(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
        className
      )}
      {...props}
    />
  );
}

export { Separator };
