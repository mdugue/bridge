"use client";

/**
 * Frag die Stadt's line while nothing is asked, on a desktop (ADR 0067):
 * where the conversation will stand, a quiet field that opens it, and
 * the palette's key beside it. The talking stage takes its place.
 */
import { MessageCircleQuestionIcon } from "lucide-react";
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
        <PlainButton
          aria-label="Orte und Ansichten suchen"
          className="mr-1.5 rounded-md border px-1.5 py-0.5 font-medium text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onSearch}
          type="button"
        >
          ⌘K
        </PlainButton>
      </div>
    </div>
  );
};
