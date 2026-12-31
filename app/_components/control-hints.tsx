"use client";

import { XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "cn";
import { HUD_GLASS } from "./hud-glass";
import type { ViewMode } from "./model-rig";
import { STORAGE_KEYS } from "./storage-keys";

/**
 * How you move, declared once. The floating bar over the scene shows the few
 * you need in the first ten seconds; the sidebar's Steuerung table shows all
 * of them. Same source, so the two can never drift apart.
 */
export interface ControlHint {
  action: string;
  key: string;
  /** shown in the floating bar as well as the sidebar table */
  primary?: boolean;
}

/** The keys that do the same on foot and in the air. */
const COMMON_KEYS: readonly ControlHint[] = [
  { key: "Shift + Klick", action: "zur Auswahl hinzufügen" },
  { key: "N", action: "nach Norden" },
  { key: "Rücktaste", action: "zur vorigen Ansicht" },
  { key: "1 – 9", action: "zu den ersten Orten" },
  { key: "⌘ / Strg + K", action: "alles durchsuchen" },
  { key: "Alt + Scroll", action: "Brennweite" },
  { key: "I", action: "befragen, was unter dem Mauszeiger steht" },
  { key: "R", action: "abreißen, was unter dem Mauszeiger steht" },
  { key: "V", action: "Bildstil wechseln" },
  { key: "M", action: "Modell" },
  { key: "Esc", action: "immersiv beenden" },
];

const WALK_HINTS: readonly ControlHint[] = [
  { key: "Ziehen", action: "umsehen", primary: true },
  { key: "W A S D", action: "gehen", primary: true },
  { key: "Klick", action: "befragen", primary: true },
  { key: "2× Klick", action: "hingehen", primary: true },
  { key: "F", action: "abheben", primary: true },
  { key: "↑ ↓ / ← →", action: "gehen / drehen" },
  { key: "Q / E", action: "drehen" },
  { key: "Shift", action: "laufen" },
  { key: "Scroll oder + / −", action: "vor / zurück, weit zurück: abheben" },
  ...COMMON_KEYS,
];

/** In the air the hand holds the city, not the head. */
const FLY_HINTS: readonly ControlHint[] = [
  { key: "Ziehen", action: "Stadt verschieben", primary: true },
  { key: "Rechts ziehen", action: "umrunden", primary: true },
  { key: "Scroll", action: "heran, ganz heran: landen", primary: true },
  { key: "Klick", action: "befragen", primary: true },
  { key: "Strg + ziehen", action: "umrunden" },
  { key: "2× Klick", action: "hinfliegen" },
  { key: "+ / −", action: "heran / zurück" },
  { key: "W A S D", action: "fliegen" },
  { key: "Q / E", action: "umrunden" },
  { key: "Leertaste / C", action: "steigen / sinken" },
  { key: "Shift", action: "schneller" },
  { key: "F", action: "landen" },
  ...COMMON_KEYS,
];

/** Modell's (plan 055): the picture is a sheet you move, not a view you turn. */
const MODEL_HINTS: readonly ControlHint[] = [
  { key: "Ziehen", action: "verschieben", primary: true },
  { key: "Scroll", action: "Maßstab", primary: true },
  { key: "Rechts ziehen", action: "drehen", primary: true },
  { key: "Klick", action: "befragen", primary: true },
  { key: "Shift + rechts ziehen", action: "neigen (Vogelschau)" },
  { key: "Q / E", action: "um 90° drehen" },
  { key: "W A S D", action: "verschieben" },
  { key: "+ / −", action: "eine Maßstabsstufe" },
  { key: "N", action: "Norden nach oben" },
  { key: "2× Klick", action: "in die Bildmitte" },
  { key: "1 – 9", action: "einen der ersten Orte in die Mitte" },
  { key: "V", action: "Bildstil wechseln" },
  { key: "M", action: "zurück in die Stadt" },
  { key: "F", action: "fliegen" },
];

/** (A phone's bar has two short rows: the joystick stands right above.) */
const WALK_TOUCH_HINTS: readonly ControlHint[] = [
  { key: "Ziehen", action: "umsehen", primary: true },
  { key: "Tippen", action: "befragen", primary: true },
  { key: "Joystick", action: "gehen", primary: true },
  { key: "2× Tippen", action: "hingehen" },
  { key: "Joystick über den Rand", action: "laufen" },
  { key: "2 Finger spreizen", action: "vorgehen" },
  { key: "2 Finger zusammen", action: "zurück, weit genug: abheben" },
];

const FLY_TOUCH_HINTS: readonly ControlHint[] = [
  { key: "Ziehen", action: "verschieben", primary: true },
  { key: "Tippen", action: "befragen", primary: true },
  { key: "2 Finger", action: "heran, umrunden", primary: true },
  { key: "2× Tippen", action: "hinfliegen" },
  { key: "2 Finger spreizen", action: "heran, ganz heran: landen" },
  { key: "2 Finger drehen", action: "umrunden" },
  { key: "2 Finger auf / ab", action: "neigen" },
  { key: "Höhenregler", action: "steigen / sinken" },
];

const MODEL_TOUCH_HINTS: readonly ControlHint[] = [
  { key: "Ziehen", action: "verschieben", primary: true },
  { key: "Tippen", action: "befragen", primary: true },
  { key: "2 Finger", action: "Maßstab, drehen", primary: true },
  { key: "2× Tippen", action: "in die Bildmitte" },
];

const HINTS: Record<
  ViewMode,
  { mouse: readonly ControlHint[]; touch: readonly ControlHint[] }
> = {
  walk: { mouse: WALK_HINTS, touch: WALK_TOUCH_HINTS },
  fly: { mouse: FLY_HINTS, touch: FLY_TOUCH_HINTS },
  model: { mouse: MODEL_HINTS, touch: MODEL_TOUCH_HINTS },
};

/** The hints for a pointer and a mode. */
export function hintsFor(
  coarse: boolean,
  mode: ViewMode
): readonly ControlHint[] {
  return HINTS[mode][coarse ? "touch" : "mouse"];
}

/** Each way of moving has its own bar: it is new when first entered. */
const DISMISSED_KEYS: Record<ViewMode, string> = {
  walk: STORAGE_KEYS.hintsDismissed,
  fly: STORAGE_KEYS.flightHintsDismissed,
  model: STORAGE_KEYS.modelHintsDismissed,
};
/** Long enough to read as a fade, short enough not to linger. */
const FADE_MS = 300;

function wasDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    // Private mode / blocked storage: show the hints, the safe default.
    return false;
  }
}

function rememberDismissed(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Nothing to do — they stay dismissed for this session either way.
  }
}

/**
 * The floating hint bar: bottom centre, over the scene, and gone when — and
 * only when — you say so. It does not time out and it does not read the
 * camera: moving around is not the same as being done reading, and a hint
 * that vanishes while you are still looking at it is worse than one that
 * waits. "Verstanden" is the one way out, a trailing action behind a hairline
 * divider (the snackbar convention), and it is remembered. Nothing is lost
 * either way: the full table lives in the panel under Steuerung. Keyed by
 * its mode where it is used, so each mode's bar opens afresh.
 */
export const ControlHintBar = ({
  coarse,
  mode,
}: {
  coarse: boolean;
  mode: ViewMode;
}) => {
  const key = DISMISSED_KEYS[mode];
  const [phase, setPhase] = useState<"gone" | "leaving" | "shown">(() =>
    wasDismissed(key) ? "gone" : "shown"
  );
  const dismiss = useCallback(() => {
    setPhase((prev) => (prev === "shown" ? "leaving" : prev));
    rememberDismissed(key);
  }, [key]);

  // Unmount once the fade has played, not before.
  useEffect(() => {
    if (phase !== "leaving") {
      return () => {
        // nothing to clean up: no fade is running
      };
    }
    const timer = setTimeout(() => setPhase("gone"), FADE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "gone") {
    return null;
  }
  // The bar is the welcome, not the manual: only the primary hints, and on a
  // touch device that is three short ones.
  const hints = hintsFor(coarse, mode).filter((hint) => hint.primary);
  return (
    <div
      className={cn(
        // (peer: on a phone what stands at the foot rises above it)
        "peer/hints pointer-events-none absolute bottom-4 z-10 flex justify-center landscape-short:top-4 landscape-short:right-36 landscape-short:bottom-auto landscape-short:left-4 landscape-short:justify-start",
        // beside the rail, which on a phone ends above the bar
        coarse ? "inset-x-3" : "inset-x-20"
      )}
      data-hints=""
      data-testid="control-hints"
    >
      <div
        className={cn(
          "pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl py-2 pl-3.5 text-[11px] transition-opacity duration-300 sm:text-xs",
          HUD_GLASS,
          phase === "leaving" && "opacity-0"
        )}
      >
        {/* The hints wrap; the action keeps the trailing edge, whatever they do. */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:gap-x-4">
          {hints.map((hint) => (
            <span className="flex items-center gap-1.5" key={hint.key}>
              <span className="inline-flex h-5 items-center whitespace-nowrap rounded-sm bg-hud-foreground/8 px-1.5 font-medium text-[10px] leading-none sm:text-[11px]">
                {hint.key}
              </span>
              {hint.action}
            </span>
          ))}
        </div>
        <button
          className="-my-2 shrink-0 self-stretch whitespace-nowrap rounded-r-2xl border-hud-foreground/10 border-l px-3.5 font-medium text-hud-foreground/75 hover:bg-hud-foreground/8 hover:text-hud-foreground"
          aria-label="Verstanden"
          onClick={dismiss}
          type="button"
        >
          {coarse ? <XIcon aria-hidden className="size-4" /> : "Verstanden"}
        </button>
      </div>
    </div>
  );
};
