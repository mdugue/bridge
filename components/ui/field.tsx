"use client";

/**
 * A control with its label and description, laid out as a row or a
 * column. The parts are plain elements (UI SDK's field would add its
 * form validation to the first load, which no form here uses); the label
 * is UI SDK's, which names any control by its `htmlFor`, a slider too.
 */
import { cn } from "cn";
import type { ComponentProps } from "react";
import { Label } from "@/components/ui/label";

function FieldGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex w-full flex-col gap-4", className)}
      data-slot="field-group"
      {...props}
    />
  );
}

const ORIENTATION = {
  vertical: "flex-col *:w-full",
  horizontal: "flex-row items-center *:data-field-label:flex-auto",
} as const;

function Field({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<"div"> & { orientation?: keyof typeof ORIENTATION }) {
  return (
    <div
      className={cn(
        "group/field flex w-full gap-2",
        ORIENTATION[orientation],
        className
      )}
      data-orientation={orientation}
      data-slot="field"
      {...props}
    />
  );
}

function FieldLabel({
  className,
  htmlFor,
  ...props
}: ComponentProps<typeof Label>) {
  return (
    <Label
      className={cn("w-fit leading-snug", className)}
      data-field-label=""
      htmlFor={htmlFor}
      {...props}
    />
  );
}

function FieldDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn(
        "text-left font-normal text-muted-foreground text-xs/relaxed leading-normal group-data-[orientation=horizontal]/field:text-balance",
        "last:mt-0 nth-last-2:-mt-1",
        "[&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4",
        className
      )}
      data-slot="field-description"
      {...props}
    />
  );
}

export { Field, FieldDescription, FieldGroup, FieldLabel };
