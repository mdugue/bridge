"use client";

/**
 * *Frag die Stadt* in the Detailansicht (ADR 0056): the questions the
 * open card offers about what it shows, and the answer to one of them
 * told back in the card, marked as a model's narration. A chip opens the
 * chat and asks there; the question carries the selection with the
 * visitor's pose (`lib/city/ask-selection.ts`), so the server's briefing
 * holds its facts. Without a key the chat asks for one first, and the
 * question waits.
 */
import { SparklesIcon } from "lucide-react";
import { askSelection, selectionQuestions } from "@/lib/city/ask-selection";
import type { AskSelection } from "@/lib/city/ask-selection";
import type { Inquiry } from "@/lib/city/inquiry";

/** A question a card asked, numbered so the same words asked again are
 *  a new request. */
export interface CardQuestion {
  about: AskSelection;
  n: number;
  text: string;
}

/** What the chat reports of a card's question once it is answered. */
export interface CardAnswer {
  n: CardQuestion["n"];
  text: string;
  model: string;
  failed: boolean;
}

/** The answer to a card's question, as the card tells it back. */
export interface CardNarration {
  about: AskSelection;
  /** the question's number (`CardQuestion.n`) */
  n: number;
  /** the answer's text, "" while it is written */
  text: string;
  /** the model's name, as the key picked it */
  model: string;
  question: string;
  failed: boolean;
}

/** The most of an answer the card tells back (characters): the rest is
 *  in the chat. */
const NARRATION_CHARS = 700;

/** The narration cut at a sentence's end within the card's room. */
function shortened(text: string): string {
  const t = text.trim();
  if (t.length <= NARRATION_CHARS) {
    return t;
  }
  const cut = t.slice(0, NARRATION_CHARS);
  const end = cut.search(/[.!?…](?=[^.!?…]*$)/u);
  return `${end > NARRATION_CHARS / 2 ? cut.slice(0, end + 1) : cut} …`;
}

/** The line over the narration: who tells it, or how it stands. */
function narrationLine(n: CardNarration): string {
  if (n.failed) {
    return "Die Antwort kam nicht zustande; mehr im Gespräch.";
  }
  if (!n.text) {
    return "Wird erzählt …";
  }
  return `Erzählt von ${n.model} (KI) auf „${n.question}“. Kann irren; Belege im Gespräch.`;
}

export const CardAsk = ({
  inquiry,
  narration,
  onAsk,
}: {
  inquiry: Inquiry;
  /** the answer to this card's question, if it asked one */
  narration: CardNarration | null;
  onAsk: (question: CardQuestion["text"], about: AskSelection) => void;
}) => {
  const about = askSelection(inquiry);
  if (!about) {
    return null;
  }
  return (
    <section
      aria-label="Frag die Stadt"
      className="mt-3 flex flex-col gap-2"
      data-testid="card-ask"
    >
      <div className="flex flex-wrap gap-1.5">
        {selectionQuestions(about).map((q) => (
          <button
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-left text-[12px] hover:bg-accent"
            data-testid="card-ask-chip"
            key={q}
            onClick={() => onAsk(q, about)}
            type="button"
          >
            <SparklesIcon aria-hidden className="size-3 text-primary" />
            {q}
          </button>
        ))}
      </div>
      {narration && (
        <figure
          className="rounded-md bg-muted/60 px-3 py-2"
          data-testid="card-narration"
        >
          <figcaption className="text-[10.5px] text-muted-foreground">
            {narrationLine(narration)}
          </figcaption>
          {narration.text && !narration.failed && (
            <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap text-foreground/90">
              {shortened(narration.text)}
            </p>
          )}
        </figure>
      )}
    </section>
  );
};
