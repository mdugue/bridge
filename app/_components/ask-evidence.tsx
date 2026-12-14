/**
 * How *Frag die Stadt*'s card marks what bears an answer out (ADR 0056,
 * `lib/city/ask-evidence.ts`): the sources it checks a finished answer
 * against — the results of the tools it used and the server's briefing —
 * a borne-out sentence's source as a small mark after it, a sentence with
 * a number the data does not hold underlined with dots as the model's own,
 * and one line that counts both.
 */
import type { UIMessage } from "@tanstack/ai-react";
import type { ReactNode } from "react";
import type { EvidenceSource, WeighedSentence } from "@/lib/city/ask-evidence";

/** What the card calls a tool's result when an entry names no source. */
const TOOL_SOURCE: Readonly<Record<string, string>> = {
  wo_bin_ich: "Szene",
  setze_zeit: "Szene",
  setze_stil: "Szene",
  datenschicht: "Szene",
};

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
            data: p.output as unknown,
          },
        ]
      : []
  );
  return briefing === undefined || briefing === null
    ? results
    : [...results, { label: "Stadtmodell", data: briefing }];
}

/** A source as the mark says it: its first name ("Wikidata, LoD2" →
 *  "Wikidata"). */
const shortSource = (quelle: string) => quelle.split(",")[0]?.trim() ?? quelle;

/** One sentence, marked by its standing. */
export const Weighed = ({
  children,
  sentence,
}: {
  children: ReactNode;
  sentence: WeighedSentence;
}) => {
  // the space after a sentence goes after its mark
  const gap = sentence.text.slice(sentence.text.trimEnd().length);
  if (sentence.standing === "unbelegt") {
    return (
      <>
        <span
          className="underline decoration-amber-600/70 decoration-dotted underline-offset-[3px] dark:decoration-amber-400/70"
          data-testid="ask-unsourced"
          title="Nicht aus dem Stadtmodell: eine Zahl darin steht in keiner Quelle, die die KI abgefragt hat"
        >
          {children}
        </span>
        {gap}
      </>
    );
  }
  if (sentence.standing === "belegt") {
    return (
      <>
        {children}
        <span
          className="ml-0.5 align-super text-[9px] font-medium text-primary"
          data-testid="ask-sourced"
          title={`Steht so in: ${sentence.quellen.join("; ")}`}
        >
          {sentence.quellen.map(shortSource).join(" · ")}
        </span>
        {gap}
      </>
    );
  }
  return (
    <>
      {children}
      {gap}
    </>
  );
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
