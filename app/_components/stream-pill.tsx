"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { stagesDoneLabel, streamingTitle } from "@/lib/city/load-stages";
import type { LoadStageState } from "@/lib/city/load-stages";

/**
 * "Erster Frame" — the loading screen at pill size, pinned to the top of the
 * live scene. Same six stages, same colours, same order: the stack became the
 * glyph, each swatch became a segment, and the layers that are still streaming
 * keep filling them while you walk around.
 *
 * It does not animate in: it is simply there when the frosted loading screen
 * is removed, part of the same single frame in which the city goes sharp. See
 * handover.ts for why nothing animates at that moment.
 */

/** The two ends of a segment, as the HUD's own foreground token. */
const FILLED = "var(--hud-foreground)";
const EMPTY = "rgb(255 255 255 / 0.18)";
/** What is still loading fills in the scene's progress ink (load-veil.ts). */
const LOADING = "var(--load-ink)";

/**
 * A warm cache finishes the remaining layers in well under a second, and a
 * progress bar that flashes past is worse than none: you see something move
 * at the top of the screen and never learn what it was. So the pill keeps the
 * floor below, and always ends on "Alles geladen" rather than vanishing
 * mid-sentence.
 */
const MIN_VISIBLE_MS = 2500;
/** How long "Alles geladen" stays after the last layer lands. */
const DONE_LINGER_MS = 1600;
const FADE_MS = 400;

/** The three bars the plate stack collapses into. */
const StackGlyph = ({ plates }: { plates: LoadStageState[] }) => {
  // The glyph reads as "layers", not as a count — the top three plate colours
  // are enough, dimmed while their layer has not landed.
  const bars = plates.slice(0, 3);
  return (
    <span aria-hidden className="relative flex flex-col gap-0.5">
      {bars.map((stage) => (
        <span
          className="h-1.25 w-3 rounded-xs transition-opacity duration-500"
          key={stage.id}
          style={{ background: stage.color, opacity: stage.done ? 1 : 0.35 }}
        />
      ))}
    </span>
  );
};

function segmentBackground(stage: LoadStageState, pct: number): string {
  if (stage.done) {
    return FILLED;
  }
  if (stage.active) {
    return `linear-gradient(90deg,${LOADING} ${pct}%,${EMPTY} ${pct}%)`;
  }
  return EMPTY;
}

/** One stage as a segment: filled when done, part-filled while it streams. */
const Segment = ({ stage }: { stage: LoadStageState }) => {
  const pct = Math.round(stage.fraction * 100);
  return (
    <span
      className="h-1 w-5.5 rounded-full"
      style={{
        background: segmentBackground(stage, pct),
      }}
    />
  );
};

/**
 * After the first full load the stages are done for good, but a flight still
 * streams tiles in. A small, late hint says so: it appears only once loading
 * has lasted HINT_DELAY_MS (a quick top-up stays invisible) and leaves as
 * soon as everything in view is in.
 */
const HINT_DELAY_MS = 1200;

const StreamingHint = ({ busy }: { busy: boolean }) => {
  // True once the current busy spell has lasted HINT_DELAY_MS; reset when
  // it ends, so the next one waits again.
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = busy
      ? setTimeout(() => setLate(true), HINT_DELAY_MS)
      : undefined;
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [busy]);
  const shown = busy && late;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-4 left-1/2 z-20 landscape-short:top-16 flex h-7 -translate-x-1/2 items-center gap-2 rounded-full px-3 text-[11px] text-hud-foreground transition-opacity duration-400",
        shown ? "opacity-100" : "opacity-0"
      )}
    >
      <span className="absolute inset-0 rounded-full bg-hud/70 backdrop-blur-lg" />
      <span className="relative size-1.5 animate-pulse rounded-full bg-hud-foreground" />
      <span className="relative">Umgebung lädt</span>
    </div>
  );
};

export const StreamPill = ({
  busy,
  stages,
}: {
  busy: boolean;
  stages: LoadStageState[];
}) => {
  const allDone = stages.every((stage) => stage.done);
  // set by the first effect (mount), not in render: the floor counts from there
  const mountedAt = useRef<number | null>(null);
  const [phase, setPhase] = useState<"gone" | "leaving" | "shown">("shown");

  // Nothing to report any more: hold the finished state briefly, and never
  // for less than the floor, then leave.
  useEffect(() => {
    const since = mountedAt.current ?? Date.now();
    mountedAt.current = since;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (allDone && phase === "shown") {
      const wait = Math.max(
        DONE_LINGER_MS,
        MIN_VISIBLE_MS - (Date.now() - since)
      );
      timer = setTimeout(() => setPhase("leaving"), wait);
    }
    return () => {
      clearTimeout(timer);
    };
  }, [allDone, phase]);

  useEffect(() => {
    const timer =
      phase === "leaving"
        ? setTimeout(() => setPhase("gone"), FADE_MS)
        : undefined;
    return () => {
      clearTimeout(timer);
    };
  }, [phase]);

  if (phase === "gone") {
    return <StreamingHint busy={busy} />;
  }
  return (
    <div
      className={cn(
        "pointer-events-none absolute top-4 left-1/2 z-20 landscape-short:top-16 flex h-9 -translate-x-1/2 items-center gap-3 rounded-full pr-3.5 pl-3 text-hud-foreground transition-opacity duration-400",
        phase === "leaving" && "opacity-0"
      )}
    >
      <span className="absolute inset-0 rounded-full bg-hud/85 shadow-lg backdrop-blur-lg" />

      <StackGlyph plates={stages.filter((stage) => stage.plate)} />
      {/* Only the stage name is announced: the segments carry no text and the
          counter beside them would otherwise repeat it. */}
      <output
        aria-live="polite"
        className="relative font-medium text-xs leading-none"
      >
        {streamingTitle(stages)}
      </output>
      <span className="relative flex gap-0.75">
        {stages.map((stage) => (
          <Segment key={stage.id} stage={stage} />
        ))}
      </span>
      <span className="relative font-mono text-[11px] leading-none tabular-nums opacity-65">
        {stagesDoneLabel(stages)}
      </span>
    </div>
  );
};
