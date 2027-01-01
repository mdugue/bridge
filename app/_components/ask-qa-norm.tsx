"use client";

/**
 * What the Prüfstand found of the questions about a design of known
 * measures (ADR 0056, lib/city/ask-norm.ts): per model how many answers
 * were right, and of every wrong one what is wrong with it.
 */
import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { normSums } from "@/lib/city/ask-norm-report";
import type { NormResult } from "@/lib/city/ask-norm-report";

export const NormResults = ({
  label,
  onSave,
  results,
}: {
  label: (model: string) => string;
  onSave: () => void;
  results: readonly NormResult[];
}) => {
  const wrong = results.filter((r) => r.faults.length > 0);
  return (
    <section className="flex flex-col gap-1.5" data-testid="ask-qa-norms">
      <h3 className="font-medium">Entwurf befragen</h3>
      <ul>
        {normSums(results).map((m) => (
          <li key={m.model}>
            {label(m.model)}: {m.right} von {m.runs} richtig, im Mittel{" "}
            {m.seconds.toFixed(1)} s
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-1">
        {wrong.map((r) => (
          <li key={`${r.model}-${r.id}`}>
            {r.question}{" "}
            <span className="text-muted-foreground">{label(r.model)}</span>
            <span className="block text-destructive">
              {r.faults.join("; ")}
            </span>
          </li>
        ))}
      </ul>
      <Button
        className="self-start"
        onClick={onSave}
        size="sm"
        variant="secondary"
      >
        <DownloadIcon /> Bericht zum Entwurf
      </Button>
    </section>
  );
};
