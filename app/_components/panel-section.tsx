"use client";

/**
 * What the settings panel is made of (ADR 0071): sections set apart by
 * their heading and by room, not by lines; sections that are folded away
 * until asked for; and rows, each one thing to do. One look for all of
 * them, whichever part of the panel they stand in.
 */
import { ChevronDownIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

const HEADING = "font-semibold text-[13px] text-foreground leading-5";
const NOTE = "text-[11px] text-muted-foreground leading-snug";

/** One section: its heading, what stands beside it, and its content. */
export const PanelSection = ({
  aside,
  children,
  className,
  title,
  ...props
}: Omit<ComponentProps<"section">, "title"> & {
  /** beside the heading: a small action or a readout */
  aside?: ReactNode;
  title: string;
}) => (
  <section
    aria-label={title}
    className={cn("flex flex-col gap-2 px-4 py-3", className)}
    {...props}
  >
    <div className="flex min-h-5 items-center justify-between gap-3">
      <h2 className={HEADING}>{title}</h2>
      {aside}
    </div>
    {children}
  </section>
);

/** A section folded to its heading until asked for. */
export const PanelFold = ({
  children,
  hint,
  title,
}: {
  children: ReactNode;
  /** what is in it, beside the heading while it is folded */
  hint?: string;
  title: string;
}) => (
  <Collapsible className="px-2 py-0.5">
    <CollapsibleTrigger className="group/fold flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
      <span className={HEADING}>{title}</span>
      <span
        aria-hidden
        className={cn(
          NOTE,
          "min-w-0 flex-1 truncate text-right group-aria-expanded/fold:invisible"
        )}
      >
        {hint}
      </span>
      <ChevronDownIcon
        aria-hidden
        className="size-3.5 shrink-0 opacity-45 transition-transform group-aria-expanded/fold:rotate-180"
      />
    </CollapsibleTrigger>
    <CollapsibleContent>
      <div className="flex flex-col gap-3 px-2 pt-1.5 pb-3">{children}</div>
    </CollapsibleContent>
  </Collapsible>
);

/** The small action beside a heading. */
export const PanelAction = ({
  className,
  ...props
}: ComponentProps<"button">) => (
  <button
    className={cn(
      "-mx-1 inline-flex items-center gap-1 rounded px-1 text-[11px] text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
      className
    )}
    type="button"
    {...props}
  />
);

/** A line that explains. */
export const PanelNote = ({ className, ...props }: ComponentProps<"p">) => (
  <p className={cn(NOTE, className)} {...props} />
);

/** The look of a row that does something: a place, a walk, a tool. */
export const PANEL_ROW =
  "flex min-h-8 w-full min-w-0 items-center gap-2.5 rounded-lg px-2 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

/** Rows under one another, as wide as the panel lets them be. */
export const PanelRows = ({ className, ...props }: ComponentProps<"div">) => (
  <div className={cn("-mx-2 flex flex-col", className)} {...props} />
);

/** One row: what it does, a line about it, and the key that also does it. */
export const PanelRow = ({
  hint,
  icon: Icon,
  label,
  note,
  ...props
}: Omit<ComponentProps<"button">, "children"> & {
  hint?: string;
  icon: LucideIcon;
  label: string;
  note?: string;
}) => (
  <button className={cn(PANEL_ROW, "py-1.5")} type="button" {...props}>
    <Icon aria-hidden className="size-3.5 shrink-0 opacity-60" />
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="font-medium leading-snug">{label}</span>
      {note && <span className={NOTE}>{note}</span>}
    </span>
    {hint && <PanelKey>{hint}</PanelKey>}
  </button>
);

/** A key, as the panel writes it. */
export const PanelKey = ({ children }: { children: ReactNode }) => (
  <kbd className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-muted px-1.5 font-medium font-sans text-[10px] text-muted-foreground leading-none">
    {children}
  </kbd>
);
