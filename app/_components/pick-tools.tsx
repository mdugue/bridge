"use client";

/**
 * The selection's tools: *Mehrere* (every question adds), *Alle zeigen*
 * (one view of all picks) and, for several, the count with its arrows.
 * Over a desktop's stack of cards (pick-stack.tsx) as small pills; on a
 * touch screen a row inside the Detailansicht's sheet (`sheet`), so the
 * sheet is the one thing that speaks there (ADR 0066).
 */
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LayersIcon,
  ScanEyeIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "cn";

export const PickTools = ({
  active,
  adding,
  children,
  count,
  onAdding,
  onShowAll,
  onStep,
  sheet = false,
}: {
  active: number;
  adding: boolean;
  /** what a desktop's stack adds after the count */
  children?: ReactNode;
  count: number;
  onAdding: (on: boolean) => void;
  onShowAll: () => void;
  onStep: (by: -1 | 1) => void;
  /** a row in the touch screen's sheet: plain, with a thumb's targets */
  sheet?: boolean;
}) => {
  const several = count > 1;
  const pill = sheet
    ? "flex h-8 items-center gap-1 rounded-full border px-3 leading-none text-foreground/80 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
    : "flex items-center gap-1 rounded-full bg-card/70 px-2.5 py-1 leading-none text-foreground/75 shadow-sm ring-1 ring-foreground/[0.06] backdrop-blur-md hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground";
  const arrow = sheet
    ? "flex size-8 items-center justify-center rounded-full"
    : "rounded-full p-1 hover:text-foreground";
  const pager = several && (
    <span className="flex items-center text-muted-foreground tabular-nums">
      <button
        aria-label="Vorige Auswahl"
        className={arrow}
        data-testid="pick-prev"
        onClick={() => onStep(-1)}
        type="button"
      >
        <ChevronLeftIcon aria-hidden className="size-3.5" />
      </button>
      <span data-testid="pick-count">
        {active + 1} / {count}
      </span>
      <button
        aria-label="Nächste Auswahl"
        className={arrow}
        data-testid="pick-next"
        onClick={() => onStep(1)}
        type="button"
      >
        <ChevronRightIcon aria-hidden className="size-3.5" />
      </button>
    </span>
  );
  return (
    <div
      className={cn(
        "pointer-events-auto flex items-center gap-1 text-[11px]",
        sheet && "-mx-1 mb-1 h-9 shrink-0 text-[12px]"
      )}
      data-testid={sheet ? "pick-tools" : undefined}
    >
      {/* in the sheet the count leads: it says which card this is */}
      {sheet && pager}
      {sheet && <span className="flex-1" />}
      <button
        aria-pressed={adding}
        className={pill}
        onClick={() => onAdding(!adding)}
        title={
          sheet
            ? "Mehrere auswählen: jedes lange Drücken fügt hinzu"
            : "Mehrere auswählen: jeder Klick fügt hinzu (oder Shift+Klick)"
        }
        type="button"
      >
        <LayersIcon aria-hidden className="size-3.5" />
        Mehrere
      </button>
      {several && (
        <button
          className={pill}
          data-testid="pick-show-all"
          onClick={onShowAll}
          title="Eine Ansicht, die alle Ausgewählten zeigt"
          type="button"
        >
          <ScanEyeIcon aria-hidden className="size-3.5" />
          Alle zeigen
        </button>
      )}
      {!sheet && pager}
      {children}
    </div>
  );
};
