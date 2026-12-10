"use client";

/**
 * Frag die Stadt's notices (ADR 0066): what an answer did to the view
 * and to the selection, said in one line at the top of the screen with
 * its way back, instead of a row in the conversation. UI SDK's toasts
 * (`@ui-sdk/react/toast`): one region, in the top layer, announced to
 * screen readers without taking focus.
 */
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastRegion,
  ToastTitle,
  createToaster,
} from "@ui-sdk/react/toast";
import type { Toaster } from "@ui-sdk/react/toast";
import { cn } from "cn";
import type { ReactNode } from "react";
import { useEffect, useSyncExternalStore } from "react";
import { ASK_CARD_ATTR } from "./agent-bridge";
import type { Bridge } from "./agent-bridge";

export type Notices = Toaster<ReactNode>;

/** The notice of a view the answer changed: it stays while the change
 *  does (the bridge says), so it has no timeout. */
const OPERATED = "ask-operated";
/** The notice of a selection the answer made: gone after a while. */
const SELECTED = "ask-selected";
const SELECTED_MS = 12_000;

/** One queue per open card. */
export function makeNotices(): Notices {
  return createToaster({ duration: SELECTED_MS });
}

/**
 * While the last answer's changes to the view stand (`bridge.changed`),
 * a notice offers the visitor's own view back, and for a trial
 * *Übernehmen*; it goes when the change does.
 */
export function useOperatedNotice(
  notices: Notices,
  bridge: Bridge,
  trial: boolean,
  idle: boolean
): void {
  const changed = useSyncExternalStore(
    bridge.subscribe,
    bridge.changed,
    () => false
  );
  const shown = changed && idle;
  useEffect(() => {
    if (!shown) {
      notices.dismiss(OPERATED);
      return;
    }
    notices(
      trial
        ? "Die Antwort zeigt eine Probeansicht"
        : "Die Antwort hat die Ansicht geändert",
      {
        id: OPERATED,
        duration: Number.POSITIVE_INFINITY,
        // it goes when the change does: a swipe or Escape would take the
        // way back while the change still stands
        dismissible: false,
        action: {
          label: trial ? "Zurück" : "Zurück zu meiner Ansicht",
          onAction: async () => {
            await bridge.undo();
          },
        },
        ...(trial
          ? { cancel: { label: "Übernehmen", onCancel: () => bridge.keep() } }
          : {}),
      }
    );
  }, [notices, bridge, trial, shown]);
}

/** After an answer replaced what was selected: the selection before it,
 *  one tap away. */
export function noticeSelected(notices: Notices, restore: () => void): void {
  notices("Die Antwort hat ihre Orte ausgewählt", {
    id: SELECTED,
    action: { label: "Vorherige Auswahl", onAction: restore },
  });
}

const BUTTON =
  "shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium whitespace-nowrap";

/** The region the notices show in: top centre on a desktop, under the
 *  card's place on a phone (whose top holds the card, taller with the
 *  Verlauf). Its buttons are the visitor's, like the card's own: the
 *  agent bridge leaves them out (`ASK_CARD_ATTR`). */
export const AskNotices = ({
  coarse,
  notices,
  tall,
}: {
  coarse: boolean;
  notices: Notices;
  /** the card shows the whole conversation (its taller frame) */
  tall: boolean;
}) => (
  <ToastRegion
    align="center"
    aria-label="Hinweise von Frag die Stadt"
    className={
      coarse
        ? cn(
            "fixed inset-x-3 m-0 h-(--toast-front-height) w-auto overflow-visible bg-transparent p-0",
            tall ? "top-[calc(80dvh+1.5rem)]" : "top-[calc(55dvh+1.5rem)]"
          )
        : "fixed top-4 left-1/2 m-0 h-(--toast-front-height) w-[min(30rem,calc(100%-2rem))] -translate-x-1/2 overflow-visible bg-transparent p-0"
    }
    side="top"
    toaster={notices}
    {...{ [ASK_CARD_ATTR]: "" }}
  >
    {(toast) => (
      <Toast
        className="absolute inset-x-0 top-0 flex items-center gap-2 rounded-full bg-foreground/90 py-1.5 pr-1.5 pl-4 text-[13px] text-background shadow-lg backdrop-blur-sm transition-[opacity,translate] duration-300 select-none not-data-front:pointer-events-none not-data-front:opacity-0 data-ending-style:opacity-0 data-starting-style:-translate-y-2 data-starting-style:opacity-0"
        data-testid={toast.id === OPERATED ? OPERATED : "ask-notice"}
      >
        <ToastTitle className="min-w-0 flex-1 truncate" />
        {toast.cancel && (
          <ToastClose
            action={toast.cancel.onCancel}
            className={`${BUTTON} text-background/85 hover:bg-background/15`}
          >
            {toast.cancel.label}
          </ToastClose>
        )}
        <ToastAction
          className={`${BUTTON} bg-background text-foreground hover:bg-background/85`}
        />
      </Toast>
    )}
  </ToastRegion>
);
