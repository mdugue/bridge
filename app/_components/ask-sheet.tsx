"use client";

/**
 * Frag die Stadt on a phone (ADR 0066): one sheet at the bottom, the one
 * thing that speaks there. Its content is the same at every height, only
 * more or less of it: the field and one line of status (the bar), the
 * answer with its places (half), the conversation before it (full). The
 * sheet sets itself: an answer raises it, a touch on the city lowers it
 * to the bar, the field's focus takes it to the top, clear of the
 * keyboard. What is rarely needed is a menu at the field. The
 * Detailansicht's sheet lies over it (inquiry-card.tsx) and this one
 * hides meanwhile: one sheet shows at a time.
 */
import { Button as PlainButton } from "@ui-sdk/react/button";
import { EllipsisIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "cn";
import { Drawer, DrawerContent, DrawerHandle } from "@/components/ui/drawer";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ASK_CARD_ATTR } from "./agent-bridge";

export type AskSnap = NonNullable<ComponentProps<typeof Drawer>["snapPoint"]>;

/** The grip, the field and the status line (scene-overlays.tsx
 *  lifts the scene's controls over it). */
export const ASK_BAR: AskSnap = "7rem";
export const ASK_HALF: AskSnap = 0.5;
export const ASK_FULL: AskSnap = 0.92;
const SNAPS: AskSnap[] = [ASK_BAR, ASK_HALF, ASK_FULL];

/** What the conversation needs of the sheet it stands in. */
export interface AskSheetPorts {
  /** it stands at the top: the whole conversation shows */
  full: boolean;
  /** the menu's own rows (the card's: a new conversation, the key, …) */
  menu: ReactNode;
  /** a question went out: the city shows while it is answered */
  onAsked: () => void;
  /** its answer ended: the sheet rises to it from the bar */
  onAnswered: () => void;
  /** the field has the focus: up, clear of the keyboard */
  onFocus: () => void;
  /** the status line was tapped: show what it stands for */
  onRaise: () => void;
}

export const AskSheet = ({
  children,
  covered,
  onClose,
  onSnap,
  snap,
}: {
  children: ReactNode;
  /** the Detailansicht's sheet lies over it */
  covered: boolean;
  onClose: () => void;
  onSnap: (snap: AskSnap) => void;
  snap: AskSnap;
}) => {
  // mounted closed and opened a frame later: a drawer that is open when
  // it mounts skips its rise
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  // a touch on the city is for the city: the sheet goes to its bar
  const raised = snap !== ASK_BAR;
  useEffect(() => {
    const lower = (event: PointerEvent) => {
      if (raised && event.target instanceof HTMLCanvasElement) {
        onSnap(ASK_BAR);
      }
    };
    document.addEventListener("pointerdown", lower, true);
    return () => document.removeEventListener("pointerdown", lower, true);
  }, [raised, onSnap]);
  return (
    <Drawer
      closeOnOutsidePress={false}
      driver="pointer"
      modal={false}
      onOpenChange={setOpen}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
      onSnapPointChange={onSnap}
      open={open}
      snapPoint={snap}
      snapPoints={SNAPS}
    >
      <DrawerContent
        backdrop={false}
        // as tall as it rises: the scroll ends where the screen does
        className={cn(
          "h-[92dvh] border border-b-0 border-popover text-sm dark:border-border",
          covered && "invisible"
        )}
        data-scene-cover={covered ? undefined : ""}
        data-testid="ask-dock"
        data-variant="sheet"
        initialFocus="none"
        {...{ [ASK_CARD_ATTR]: "" }}
      >
        <DrawerHandle aria-label="Frag die Stadt höher oder tiefer stellen" />
        {children}
      </DrawerContent>
    </Drawer>
  );
};

/** One row of the menu. */
export const SheetMenuItem = ({
  children,
  icon,
  ...props
}: Omit<ComponentProps<typeof PlainButton>, "children"> & {
  children: ReactNode;
  icon: ReactNode;
}) => (
  <PlainButton
    className="flex h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[14px] hover:bg-accent aria-pressed:bg-accent [&_svg]:size-4 [&_svg]:text-muted-foreground"
    data-menu-item=""
    type="button"
    {...props}
  >
    {icon}
    {children}
  </PlainButton>
);

/**
 * What is rarely needed, behind one button at the field: the voice, a
 * new conversation, the key, the way out and the note that the answers
 * are generated. A press on one of its rows closes it.
 */
export const SheetMenu = ({
  children,
  compact = false,
}: {
  children: ReactNode;
  /** a desktop's: a quiet round button and rows sized for a pointer */
  compact?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label="Mehr"
        className={cn(
          "flex shrink-0 items-center justify-center text-muted-foreground aria-expanded:bg-accent",
          compact
            ? "size-9 rounded-full hover:bg-muted hover:text-foreground aria-expanded:text-foreground"
            : "size-11 rounded-md border"
        )}
        data-testid="ask-more"
      >
        <EllipsisIcon className={compact ? "size-4" : "size-5"} />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className={cn(
          compact
            ? "w-64 gap-0.5 rounded-xl p-1 shadow-lg [&_[data-menu-item]]:h-8 [&_[data-menu-item]]:gap-2 [&_[data-menu-item]]:rounded-lg [&_[data-menu-item]]:px-2 [&_[data-menu-item]]:text-[13px] [&_[data-menu-item]_svg]:size-3.5"
            : "w-[min(19rem,calc(100vw-1.5rem))] gap-1 p-1.5"
        )}
        sideOffset={compact ? 10 : undefined}
        data-testid="ask-menu"
        onClick={(event) => {
          // a row's press is done; the voice's switches stay to be seen
          if ((event.target as HTMLElement).closest("[data-menu-row] button")) {
            setOpen(false);
          }
        }}
        side="top"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
};

/** What the status line offers besides its words. */
export interface SheetNotice {
  actions: readonly { label: string; run: () => void }[];
  id: string;
  text: string;
}

/**
 * The bar's one line: what happens now (a question on its way), what an
 * answer did (its notice, with the way back) or how the last answer
 * begins. A tap on its words raises the sheet to what they stand for.
 */
export const SheetStatus = ({
  notice,
  onRaise,
  text,
  working,
}: {
  notice: SheetNotice | null;
  onRaise: () => void;
  text: string;
  /** a question is being answered */
  working: boolean;
}) => (
  <div
    aria-live="polite"
    className="flex h-10 shrink-0 items-center gap-1.5 px-4 text-[13px] text-muted-foreground"
    data-testid={notice?.id ?? "ask-status"}
  >
    <PlainButton
      className={cn(
        "min-w-0 flex-1 truncate py-2 text-left",
        working && "animate-pulse",
        notice && "text-foreground"
      )}
      onClick={onRaise}
      type="button"
    >
      {notice?.text ?? text}
    </PlainButton>
    {notice?.actions.map((a) => (
      <PlainButton
        className="shrink-0 rounded-full px-2.5 py-1.5 font-medium text-primary hover:bg-accent"
        key={a.label}
        onClick={() => a.run()}
        type="button"
      >
        {a.label}
      </PlainButton>
    ))}
  </div>
);
