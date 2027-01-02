"use client";

/**
 * What one asks *Frag die Stadt* of the loaded designs, under their bar
 * (design-bar.tsx, ADR 0054): a question a press, and beside them what
 * goes to the visitor's AI provider with an answer. The measuring is
 * design-ask.ts's.
 */
import { Button } from "@ui-sdk/react/button";
import { cn } from "cn";
import { SparklesIcon } from "lucide-react";
import { DESIGN_GOES_OUT, designQuestions } from "@/lib/city/design-questions";
import { PANEL_ROW, PanelNote } from "./panel-section";

export const DesignAskCard = ({
  className,
  designs,
  onAsk,
}: {
  className?: string;
  /** how many designs there are to ask about */
  designs: number;
  onAsk: (question: string) => void;
}) => (
  <section
    aria-label="Fragen zum Entwurf"
    className={cn(
      "pointer-events-auto flex w-full max-w-md select-text flex-col gap-1 rounded-2xl border bg-popover p-2 text-popover-foreground shadow-lg",
      className
    )}
  >
    {designQuestions(designs).map((q) => (
      <Button
        className={cn(PANEL_ROW, "py-1.5 pointer-coarse:min-h-11")}
        data-testid="design-question"
        key={q}
        onClick={() => onAsk(q)}
      >
        <SparklesIcon aria-hidden className="size-3.5 shrink-0 text-primary" />
        {q}
      </Button>
    ))}
    <PanelNote className="px-2 pb-1">{DESIGN_GOES_OUT}</PanelNote>
  </section>
);
