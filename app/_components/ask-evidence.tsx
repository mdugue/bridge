/**
 * How *Frag die Stadt*'s card marks what bears an answer out (ADR 0056,
 * `lib/city/ask-evidence.ts`): the sources it checks a finished answer
 * against — the results of the tools it used and the server's briefing —
 * a borne-out passage's source as a small book after it, which lights the
 * passage, a sentence with a number the data does not hold underlined with
 * dots as the model's own, and one line that counts both.
 */
import type { UIMessage } from "@tanstack/ai-react";
import { BookOpenIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { EvidenceSource, WeighedSentence } from "@/lib/city/ask-evidence";

/** What the card calls a tool's result when an entry names no source. */
const TOOL_SOURCE: Readonly<Record<string, string>> = {
  bediene: "Szene",
};

/** The times of day an answer set the scene to: a `bediene` result says
 *  only that it was done. None when it was refused. */
function timesSet(input: unknown, output: unknown): unknown[] {
  if ((output as { ok?: unknown } | null)?.ok !== true) {
    return [];
  }
  const steps = (input as { schritte?: unknown } | undefined)?.schritte;
  return Array.isArray(steps)
    ? (steps as { action?: unknown; args?: unknown }[])
        .filter((s) => s?.action === "setTime")
        .map((s) => s.args)
    : [];
}

/** The sources an answer is checked against: every tool result it got
 *  (not the follow-ups), and the briefing. */
export function evidenceSources(
  parts: readonly UIMessage["parts"][number][],
  briefing: unknown
): EvidenceSource[] {
  const results = parts.flatMap((p) =>
    p.type === "tool-call" && p.name !== "vorschlaege" && p.output !== undefined
      ? [
          {
            label: TOOL_SOURCE[p.name] ?? "Stadtmodell",
            data:
              p.name === "bediene"
                ? { zeit: timesSet(p.input, p.output) }
                : (p.output as unknown),
          },
        ]
      : []
  );
  return briefing === undefined || briefing === null
    ? results
    : [...results, { label: "Stadtmodell", data: briefing }];
}

/** The most finds a mark's hint lists. */
const FINDS = 4;

/**
 * The mark after a borne-out passage: a small book that names the source
 * and what it holds of the passage. While it is pointed at, focused or
 * tapped open, the passage it stands for is lit.
 */
const SourceMark = ({
  onOpen,
  passage,
}: {
  onOpen: (open: boolean) => void;
  passage: readonly WeighedSentence[];
}) => {
  const source = passage[0]?.quellen.join("; ") ?? "";
  const finds = [...new Set(passage.flatMap((s) => s.funde))];
  return (
    <Tooltip delay={80} onOpenChange={onOpen} toggleable type="description">
      <TooltipTrigger
        aria-label={`Quelle: ${source}`}
        className="relative ml-0.5 inline-flex cursor-help rounded-sm align-[0.2em] text-primary/70 outline-none after:absolute after:-inset-2 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
        data-source=""
        data-testid="ask-sourced"
      >
        <BookOpenIcon aria-hidden className="size-[0.8em]" />
      </TooltipTrigger>
      {/* inside the answer's paragraph, which holds no div; below, clear of
          the passage it lights */}
      <TooltipContent
        data-testid="ask-source-hint"
        render={<span />}
        side="bottom"
      >
        <span className="block font-medium">{source}</span>
        {finds.length > 0 && (
          <span className="block text-muted-foreground">
            Dort steht: {finds.slice(0, FINDS).join(" · ")}
            {finds.length > FINDS && " …"}
          </span>
        )}
      </TooltipContent>
    </Tooltip>
  );
};

/** One passage of an answer (`passagesOf`), marked by its standing;
 *  `children` draws its sentences. */
export const Passage = ({
  children,
  passage,
}: {
  children: ReactNode;
  passage: readonly WeighedSentence[];
}) => {
  const [lit, setLit] = useState(false);
  const standing = passage[0]?.standing ?? "frei";
  if (standing === "unbelegt") {
    return (
      <span
        className="underline decoration-amber-600/70 decoration-dotted underline-offset-[3px] dark:decoration-amber-400/70"
        data-testid="ask-unsourced"
        title="Nicht aus dem Stadtmodell: eine Zahl darin steht in keiner Quelle, die die KI abgefragt hat"
      >
        {children}
      </span>
    );
  }
  if (standing === "belegt") {
    return (
      <>
        <span
          className="rounded-xs box-decoration-clone transition-colors duration-150 data-lit:bg-primary/15 dark:data-lit:bg-primary/40 motion-reduce:transition-none"
          data-lit={lit ? "" : undefined}
          data-testid="ask-passage"
        >
          {children}
        </span>
        <SourceMark onOpen={setLit} passage={passage} />
      </>
    );
  }
  return <span>{children}</span>;
};

/** The count under a finished answer. */
export const EvidenceLine = ({
  count,
}: {
  count: { belegt: number; unbelegt: number };
}) => (
  <p
    className="text-[10.5px] text-muted-foreground"
    data-testid="ask-evidence"
    title="Geprüft werden Zahlen, Jahre und Namen gegen das, was die KI im Stadtmodell nachgeschlagen hat. Gepunktet: eine Zahl, die keine Quelle hält."
  >
    {count.belegt} {count.belegt === 1 ? "Satz" : "Sätze"} belegt
    {count.unbelegt > 0 &&
      ` · ${count.unbelegt} mit Angaben, die nicht aus dem Stadtmodell stammen`}
  </p>
);
