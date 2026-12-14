"use client";

/**
 * A month to pick one day from: UI SDK's calendar in the HUD's small
 * cells. Days come and go as `Date`s at local midnight; the calendar
 * itself speaks ISO dates and names months in the page's language.
 */
import {
  Calendar as CalendarRoot,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "@ui-sdk/react/calendar";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

const two = (n: number) => String(n).padStart(2, "0");

/** A local day as the calendar's ISO date. */
const isoDay = (day: Date) =>
  `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;

/** An ISO date as that day's local midnight. */
function localDay(iso: string): Date {
  const [year = 1970, month = 1, day = 1] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

const STEP =
  "size-6 text-muted-foreground hover:text-foreground data-disabled:opacity-40";

function Calendar({
  className,
  selected,
  onSelect,
}: {
  className?: string;
  onSelect: (day: Date) => void;
  selected: Date;
}) {
  return (
    <CalendarRoot
      className={cn("flex w-fit flex-col gap-2 p-3", className)}
      onValueChange={(value) => {
        if (typeof value === "string") {
          onSelect(localDay(value));
        }
      }}
      value={isoDay(selected)}
    >
      <div className="flex items-center justify-between gap-1">
        <CalendarPrevious
          aria-label="Vorheriger Monat"
          render={<Button className={STEP} size="icon-sm" variant="ghost" />}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </CalendarPrevious>
        <CalendarHeading className="text-xs font-medium" />
        <CalendarNext
          aria-label="Nächster Monat"
          render={<Button className={STEP} size="icon-sm" variant="ghost" />}
        >
          <ChevronRightIcon aria-hidden="true" />
        </CalendarNext>
      </div>
      <CalendarGrid className="border-separate border-spacing-0">
        <CalendarWeekdays>
          {(index) => (
            <CalendarWeekday
              className="size-6 p-0 text-[0.625rem] font-normal text-muted-foreground"
              index={index}
            />
          )}
        </CalendarWeekdays>
        <CalendarWeeks>
          {(cell) => (
            <CalendarDay
              className="size-6 rounded-md p-0 text-center text-xs tabular-nums outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 data-disabled:pointer-events-none data-disabled:opacity-40 data-outside:text-muted-foreground/60 data-selected:bg-primary data-selected:text-primary-foreground data-today:font-semibold data-today:not-data-selected:bg-muted"
              value={cell.date}
            />
          )}
        </CalendarWeeks>
      </CalendarGrid>
    </CalendarRoot>
  );
}

export { Calendar };
