"use client";

/**
 * The chat's scroller: it keeps the newest line in view while an answer
 * streams in, and lets go the moment the reader scrolls back up, until
 * they return to the end themselves.
 */
import { cn } from "cn";
import { Fragment, useEffect, useRef } from "react";
import type { ComponentProps } from "react";

/** How close to the end (px) still counts as reading the newest line. */
const END_SLACK_PX = 48;

/**
 * The scroller shares no state, so its provider is a fragment; the name
 * stays until the open Frag-die-Stadt drafts have landed, whose diffs a
 * re-indented transcript would break.
 */
const MessageScrollerProvider = Fragment;

/** Keep `el` at its end while `content` grows, unless the reader left
 *  it: only a scroll back up lets go (growth, and the scroll our own
 *  pinning causes, never move the view up), and reaching the end again
 *  takes hold. */
function followEnd(el: HTMLElement, content: Element) {
  let atEnd = true;
  let lastTop = el.scrollTop;
  const onScroll = () => {
    const top = el.scrollTop;
    if (el.scrollHeight - top - el.clientHeight <= END_SLACK_PX) {
      atEnd = true;
    } else if (top < lastTop) {
      atEnd = false;
    }
    lastTop = top;
  };
  const grown = new ResizeObserver(() => {
    if (atEnd) {
      el.scrollTop = el.scrollHeight;
    }
  });
  el.addEventListener("scroll", onScroll, { passive: true });
  grown.observe(content);
  return () => {
    el.removeEventListener("scroll", onScroll);
    grown.disconnect();
  };
}

function MessageScroller({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative flex size-full min-h-0 flex-col overflow-hidden",
        className
      )}
      {...props}
    />
  );
}

/** Follows its content's growth while the reader is at the end. */
function MessageScrollerViewport({
  className,
  children,
  ...props
}: ComponentProps<"section">) {
  const viewport = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = viewport.current;
    const content = el?.firstElementChild;
    return el && content ? followEnd(el, content) : undefined;
  }, []);
  return (
    <section
      aria-label="Gespräch"
      className={cn(
        "size-full min-h-0 min-w-0 scroll-fade-b scrollbar-thin scrollbar-gutter-stable overflow-y-auto overscroll-contain contain-content",
        className
      )}
      ref={viewport}
      {...props}
    >
      {children}
    </section>
  );
}

function MessageScrollerContent({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      aria-relevant="additions"
      className={cn("flex h-max min-h-full flex-col gap-6", className)}
      role="log"
      {...props}
    />
  );
}

function MessageScrollerItem({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "min-w-0 shrink-0 [contain-intrinsic-size:auto_10rem] [content-visibility:auto]",
        className
      )}
      {...props}
    />
  );
}

export {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
};
