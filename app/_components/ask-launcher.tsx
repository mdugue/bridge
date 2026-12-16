"use client";

/**
 * Frag die Stadt's line while nothing is asked, on a desktop (ADR 0067):
 * where the conversation will stand, a quiet field that opens it, and
 * the search beside it, with its key. The talking stage takes its place.
 */
import { MessageCircleQuestionIcon, SearchIcon } from "lucide-react";
import { Button as PlainButton } from "@ui-sdk/react/button";
import { useSidebar } from "@/components/ui/sidebar";
import { leftTaken, stageClass } from "./ask-stage";
import { useSceneStatus } from "./scene-status";

export const AskLauncher = ({
  asking,
  coarse,
  onOpen,
  onSearch,
  walking,
}: {
  /** the stage stands in the line's place */
  asking: boolean;
  /** a phone's question has its own sheet (ask-sheet.tsx) */
  coarse: boolean;
  /** a walk's card has the bottom */
  walking: boolean;
  onOpen: () => void;
  onSearch: () => void;
}) => {
  const { isMobile, open } = useSidebar();
  const aside = open && !isMobile;
  const cards = useSceneStatus("inquiry") !== null;
  const mode = useSceneStatus("mode");
  if (asking || coarse || walking) {
    return null;
  }
  return (
    <div className={stageClass(aside, leftTaken(aside, cards, mode))}>
      <div className="pointer-events-auto mx-auto flex w-full max-w-[36rem] items-center gap-1 rounded-[1.5rem] border border-white/60 bg-background/90 p-1.5 shadow-[0_8px_30px_rgb(20_12_40/0.18)] backdrop-blur-xl">
        <PlainButton
          className="flex h-9 flex-1 items-center gap-2.5 rounded-full pr-3 pl-2.5 text-left text-[14px] text-muted-foreground/80 hover:text-foreground"
          data-testid="ask-launcher"
          onClick={onOpen}
          type="button"
        >
          <MessageCircleQuestionIcon aria-hidden className="size-4" />
          Frag die Stadt …
        </PlainButton>
        {/* ⌘K is the search's alone: the line itself opens with a click
            or the toolbar's Fragen */}
        <PlainButton
          aria-label="Orte, Ansichten und Bildstile suchen (⌘K)"
          className="mr-1 flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onSearch}
          title="Orte, Ansichten und Bildstile suchen"
          type="button"
        >
          <SearchIcon aria-hidden className="size-3.5" />
          Suchen
          <kbd className="rounded border px-1 font-sans text-[10.5px]">⌘K</kbd>
        </PlainButton>
      </div>
    </div>
  );
};
